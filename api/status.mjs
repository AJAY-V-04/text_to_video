// POST /api/status: report whether a job is done, with the video URL if so.
import { AppError, callRouter, handle } from "./_lib.mjs";

// Only job paths, so the token can't be used for other router calls.
const JOB_PATH = /^\/fal-ai(\/[a-z0-9][a-z0-9._-]*)+\/requests\/[a-z0-9-]+$/i;

export const POST = handle(async ({ job }) => {
  if (typeof job !== "string" || !JOB_PATH.test(job)) throw new AppError(400, "Invalid job.");

  const { status } = await callRouter(`${job}/status`);
  if (status === "IN_QUEUE" || status === "IN_PROGRESS") return { status };
  if (status !== "COMPLETED") throw new AppError(502, "Generation failed. Try again.");

  const url = (await callRouter(job)).video?.url;
  if (!url) throw new AppError(502, "The provider returned no video. Try again.");
  return { status, url };
});
