// Offline tests for the Vercel functions: `node --test tests/api.test.mjs`
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { POST as generate } from "../api/generate.mjs";
import { POST as free } from "../api/free.mjs";
import { POST as status } from "../api/status.mjs";

const MODEL = "Wan-AI/Wan2.1-T2V-1.3B";
const JOB = "/fal-ai/wan/requests/abc-123";
let calls, replies;

beforeEach(() => {
  process.env.HF_TOKEN = "hf_test";
  process.env.APP_PASSWORD = "secret";
  process.env.MAGICHOUR_API_KEY = "mh_test";
  calls = [];
  replies = [];
  console.error = () => {};
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    const [code, body] = replies.shift();
    if (body instanceof Response) return body;
    return Response.json(body, { status: code });
  };
});

async function send(handler, body) {
  const response = await handler(new Request("http://x/", { method: "POST", body: JSON.stringify(body) }));
  return [response.status, await response.json()];
}

test("starts a job", async () => {
  replies = [[200, { response_url: `https://queue.fal.run${JOB}` }]];
  assert.deepEqual(await send(generate, { password: "secret", prompt: " cat ", model: MODEL, negativePrompt: "blur" }), [200, { job: JOB }]);
  assert.equal(calls[0].url, "https://router.huggingface.co/fal-ai/fal-ai/wan/v2.1/1.3b/text-to-video?_subdomain=queue");
  assert.deepEqual(JSON.parse(calls[0].options.body), { prompt: "cat", negative_prompt: "blur" });
});

test("refuses bad input without calling Hugging Face", async () => {
  for (const [handler, body, code] of [
    [generate, { password: "wrong", prompt: "cat", model: MODEL }, 401],
    [generate, { prompt: "cat", model: MODEL }, 401],
    [generate, { password: "secret", prompt: " ", model: MODEL }, 400],
    [generate, { password: "secret", prompt: "cat", model: "toString" }, 400],
    [free, { password: "wrong", prompt: "cat" }, 401],
    [free, { password: "secret", prompt: "" }, 400],
    [status, { password: "wrong", job: JOB }, 401],
    [status, { password: "secret", job: "/fal-ai/../v1/requests/a" }, 400],
    [status, { password: "secret", job: "/other" }, 400],
    [status, { password: "secret", job: "magichour:../files" }, 400],
    [status, null, 400],
  ]) assert.equal((await send(handler, body))[0], code);
  assert.equal(calls.length, 0);
});

test("stays closed when no password is configured", async () => {
  delete process.env.APP_PASSWORD;
  const [code, body] = await send(generate, { password: "", prompt: "cat", model: MODEL });
  assert.equal(code, 500);
  assert.match(body.error, /settings: APP_PASSWORD\./);
  assert.equal(calls.length, 0);
});

test("reports progress, then the video", async () => {
  replies = [[202, { status: "IN_PROGRESS" }], [200, { status: "COMPLETED" }], [200, { video: { url: "https://v/x.mp4" } }]];
  const body = { password: "secret", job: JOB };
  assert.deepEqual(await send(status, body), [200, { status: "IN_PROGRESS" }]);
  assert.deepEqual(await send(status, body), [200, { status: "COMPLETED", url: "https://v/x.mp4" }]);
});

test("explains missing credits", async () => {
  replies = [[402, {}]];
  const [code, body] = await send(generate, { password: "secret", prompt: "cat", model: MODEL });
  assert.equal(code, 502);
  assert.match(body.error, /credits/);
});

const stream = (...messages) => new Response(messages.map((message) => `data: ${JSON.stringify(message)}\n\n`).join(""));
const CONFIG = [200, { dependencies: [{ id: 4, api_name: "text_to_video" }] }];

test("free model returns the video itself", async () => {
  replies = [CONFIG, [200, { event_id: "e" }],
    [200, stream({ msg: "process_starts" }, { msg: "process_completed", success: true, output: { data: [{ video: { path: "/tmp/v.mp4" } }, 1] } })],
    [200, new Response("mp4-bytes")]];
  const response = await free(new Request("http://x/", { method: "POST", body: JSON.stringify({ password: "secret", prompt: "cat" }) }));
  assert.equal(response.headers.get("content-type"), "video/mp4");
  assert.equal(await response.text(), "mp4-bytes");
  const join = JSON.parse(calls[1].options.body);
  assert.equal(join.fn_index, 4);
  assert.equal(join.data[0], "cat");
  assert.equal(join.data.length, 13);
  assert.equal(calls[1].options.headers["X-HF-Authorization"], "Bearer hf_test");
  assert.match(calls[3].url, /gradio_api\/file=\/tmp\/v\.mp4$/);
});

test("free model explains a used-up allowance", async () => {
  for (const [wait, expected] of [
    ["5:01:00", "Try again in 5:01:00 (h:m:s)."],
    ["0:00:00", "It resets 24 hours after your first video of the day."],
  ]) {
    replies = [CONFIG, [200, { event_id: "e" }],
      [200, stream({ msg: "process_completed", success: false, output: { error: `You have exceeded your ZeroGPU quota (120s requested vs. 3s left). Try again in ${wait}` } })]];
    const [code, body] = await send(free, { password: "secret", prompt: "cat" });
    assert.equal(code, 429);
    assert.equal(body.error, `Not enough free GPU time left today. A video needs 120s available and you have 3s. ${expected}`);
  }
});

test("Magic Hour: starts, waits and returns the video", async () => {
  replies = [[200, { id: "abc123" }], [200, { status: "queued" }], [200, { status: "rendering" }],
    [200, { status: "complete", downloads: [{ url: "https://v/y.mp4" }] }]];
  const job = "magichour:abc123";
  assert.deepEqual(await send(generate, { password: "secret", prompt: "cat", model: "magichour" }), [200, { job }]);
  const body = JSON.parse(calls[0].options.body);
  assert.equal(calls[0].url, "https://api.magichour.ai/v1/text-to-video");
  assert.equal(calls[0].options.headers.Authorization, "Bearer mh_test");
  assert.equal(body.resolution, "480p");
  assert.equal(body.style.prompt, "cat");
  for (const expected of [{ status: "IN_QUEUE" }, { status: "IN_PROGRESS" }, { status: "COMPLETED", url: "https://v/y.mp4" }]) {
    assert.deepEqual(await send(status, { password: "secret", job }), [200, expected]);
  }
  assert.equal(calls[1].url, "https://api.magichour.ai/v1/video-projects/abc123");
});

test("Magic Hour: explains failures", async () => {
  const body = { password: "secret", prompt: "cat", model: "magichour" };
  replies = [[401, {}], [422, { message: "Not enough credits" }], [200, { status: "error", error: { message: "blocked" } }]];
  assert.match((await send(generate, body))[1].error, /MAGICHOUR_API_KEY/);
  assert.match((await send(generate, body))[1].error, /Not enough credits/);
  assert.match((await send(status, { password: "secret", job: "magichour:a" }))[1].error, /blocked/);
  delete process.env.MAGICHOUR_API_KEY;
  assert.match((await send(generate, body))[1].error, /settings: MAGICHOUR_API_KEY\./);
});
