// POST /api/free: generate a video on a free Hugging Face Space (ZeroGPU).
// Uses the token owner's daily GPU allowance instead of paid credits.
// Waits for the result and returns the MP4 itself.
import { AppError, handle, readPrompts, requireSettings } from "./_lib.mjs";

const SPACE = "https://lightricks-ltx-video-distilled.hf.space";
const API = `${SPACE}/gradio_api`;
const ENDPOINT = "text_to_video";
const SECONDS = 3;
const TIMEOUT_MS = 280_000; // Vercel stops functions at 300 seconds

async function call(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "X-HF-Authorization": `Bearer ${process.env.HF_TOKEN.trim()}`, ...options.headers },
  });
  if (!response.ok) {
    console.error("Space error", response.status, url);
    throw new AppError(502, `The free video service is unavailable (error ${response.status}). Try again later.`);
  }
  return response;
}

// Read the event stream until the job completes; return its final message.
async function waitForResult(response) {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const message = JSON.parse(line.slice(5));
      if (message.msg === "process_completed") return message;
    }
  }
  throw new AppError(502, "The free video service stopped before finishing. Try again.");
}

function explainFailure(output) {
  const reason = output?.error ?? "";
  console.error("Space job failed:", reason);
  // The Space only suggests signing in when it saw no valid account.
  if (/authenticate with/i.test(reason)) {
    return new AppError(502, "The free video service did not recognise HF_TOKEN. Create a new token and update it in Vercel.");
  }
  if (/quota/i.test(reason)) {
    const [, needed, left] = reason.match(/(\d+)s requested vs\. (-?\d+)s left/) ?? [];
    const wait = reason.match(/Try again in ([\d:]+)/)?.[1];
    // The Space sometimes reports a wait of 0:00:00, which means nothing.
    const when = wait && /[1-9]/.test(wait)
      ? `Try again in ${wait} (h:m:s).`
      : "It resets 24 hours after your first video of the day.";
    const amount = needed ? ` A video needs ${needed}s available and you have ${Math.max(0, left)}s.` : "";
    return new AppError(429, `Not enough free GPU time left today.${amount} ${when}`);
  }
  return new AppError(502, reason ? `The free video service failed: ${reason}` : "The free video service failed. Try again.");
}

export const POST = handle(async (input) => {
  const { prompt, negativePrompt } = readPrompts(input);
  requireSettings("HF_TOKEN");
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const config = await (await call(`${SPACE}/config`, { signal })).json();
    const fn = config.dependencies.find((item) => item.api_name === ENDPOINT);
    if (!fn) throw new AppError(502, "The free video service has changed and needs an update here.");

    const session = crypto.randomUUID();
    await call(`${API}/queue/join`, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fn_index: fn.id,
        session_hash: session,
        // prompt, negative prompt, image, video, height, width, mode, seconds,
        // input frames, seed, randomize seed, guidance, improve texture
        data: [
          prompt, negativePrompt || "worst quality, inconsistent motion, blurry, jittery, distorted",
          null, null, 512, 704, "text-to-video", SECONDS, 9, 42, true, 1, true,
        ],
      }),
    });
    const { success, output } = await waitForResult(await call(`${API}/queue/data?session_hash=${session}`, { signal }));
    if (!success) throw explainFailure(output);

    const path = output.data?.[0]?.video?.path;
    if (!path) throw new AppError(502, "The free video service returned no video. Try again.");
    const video = await call(`${API}/file=${path}`, { signal });
    return new Response(video.body, { headers: { "Content-Type": "video/mp4", "Cache-Control": "no-store" } });
  } catch (error) {
    if (signal.aborted) throw new AppError(504, "The free video service is busy. Try again later.");
    throw error;
  }
});
