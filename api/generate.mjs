// POST /api/generate: start a video job and return its ID.
import { AppError, callRouter, handle, MODELS } from "./_lib.mjs";

export const POST = handle(async ({ prompt, model, negativePrompt }) => {
  const text = typeof prompt === "string" ? prompt.trim() : "";
  if (!text) throw new AppError(400, "Enter a prompt first.");
  if (text.length > 2000) throw new AppError(400, "The prompt is too long (2000 characters at most).");
  if (!Object.hasOwn(MODELS, model)) throw new AppError(400, "Unknown model.");

  const body = { prompt: text };
  if (typeof negativePrompt === "string" && negativePrompt.trim()) {
    body.negative_prompt = negativePrompt.trim().slice(0, 2000);
  }
  const job = await callRouter(`/${MODELS[model]}`, body);
  if (!job.response_url) throw new AppError(502, "The provider did not accept the job. Try again.");
  // The provider's path can differ from the model route, so keep its own.
  return { job: new URL(job.response_url).pathname };
});
