// Offline tests for the Vercel functions: `node --test tests/api.test.mjs`
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { POST as generate } from "../api/generate.mjs";
import { POST as status } from "../api/status.mjs";

const MODEL = "Wan-AI/Wan2.1-T2V-1.3B";
const JOB = "/fal-ai/wan/requests/abc-123";
let calls, replies;

beforeEach(() => {
  process.env.HF_TOKEN = "hf_test";
  process.env.APP_PASSWORD = "secret";
  calls = [];
  replies = [];
  console.error = () => {};
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    const [code, body] = replies.shift();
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
    [status, { password: "wrong", job: JOB }, 401],
    [status, { password: "secret", job: "/fal-ai/../v1/requests/a" }, 400],
    [status, { password: "secret", job: "/other" }, 400],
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
