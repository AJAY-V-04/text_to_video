// POST /api/generate: start a paid video job and return its ID.
import { AppError, callRouter, handle, MODELS, readPrompts } from "./_lib.mjs";

export const POST = handle(async (input) => {
  const { prompt, negativePrompt } = readPrompts(input);
  const route = Object.hasOwn(MODELS, input.model) && MODELS[input.model];
  if (!route) throw new AppError(400, "Unknown model.");

  const body = { prompt, ...(negativePrompt && { negative_prompt: negativePrompt }) };
  const job = await callRouter(`/${route}`, body);
  if (!job.response_url) throw new AppError(502, "The provider did not accept the job. Try again.");
  // The provider's path can differ from the model route, so keep its own.
  return { job: new URL(job.response_url).pathname };
});
