// POST /api/status: report whether a job is done, with the video URL if so.
import { AppError, callRouter, handle } from "./_lib.mjs";
import { checkVideo } from "./_magichour.mjs";

// Only job IDs, so the keys can't be used for other calls.
const JOB_PATH = /^\/fal-ai(\/[a-z0-9][a-z0-9._-]*)+\/requests\/[a-z0-9-]+$/i;
const MAGIC_HOUR_JOB = /^magichour:([a-z0-9_-]+)$/i;

export const POST = handle(async ({ job }) => {
  const magicHourId = typeof job === "string" && job.match(MAGIC_HOUR_JOB)?.[1];
  if (magicHourId) return checkVideo(magicHourId);
  if (typeof job !== "string" || !JOB_PATH.test(job)) throw new AppError(400, "Invalid job.");

  const { status } = await callRouter(`${job}/status`);
  if (status === "IN_QUEUE" || status === "IN_PROGRESS") return { status };
  if (status !== "COMPLETED") throw new AppError(502, "Generation failed. Try again.");

  const url = (await callRouter(job)).video?.url;
  if (!url) throw new AppError(502, "The provider returned no video. Try again.");
  return { status, url };
});
