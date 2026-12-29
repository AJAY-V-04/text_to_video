// Magic Hour (https://magichour.ai): free sign-up and daily credits.
import { AppError, requireSettings } from "./_lib.mjs";

const API = "https://api.magichour.ai/v1";
const SECONDS = 3;

async function call(path, body) {
  requireSettings("MAGICHOUR_API_KEY");
  const response = await fetch(`${API}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${process.env.MAGICHOUR_API_KEY.trim()}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });
  if (response.ok) return response.json();

  const text = await response.text();
  console.error("Magic Hour error", response.status, text.slice(0, 500));
  if (response.status === 401) {
    throw new AppError(502, "Magic Hour rejected the key. Check MAGICHOUR_API_KEY in Vercel.");
  }
  let reason;
  try {
    reason = JSON.parse(text).message;
  } catch {}
  const detail = typeof reason === "string" && reason ? reason.slice(0, 300) : `error ${response.status}`;
  throw new AppError(502, `Magic Hour could not make the video: ${detail}`);
}

// Start a video and return its ID.
export async function startVideo({ prompt, negativePrompt }) {
  const { id } = await call("/text-to-video", {
    name: "Text to Video site",
    model: "ltx-2.5",
    resolution: "480p", // the highest this model offers on the free plan
    aspect_ratio: "16:9",
    end_seconds: SECONDS,
    audio: true, // no extra credits
    // The API has no negative prompt field.
    style: { prompt: negativePrompt ? `${prompt}\nAvoid: ${negativePrompt}` : prompt },
  });
  if (!id) throw new AppError(502, "Magic Hour did not accept the job. Try again.");
  return id;
}

// Return the state of a video in the same shape as the Hugging Face models.
export async function checkVideo(id) {
  const { status, downloads, error } = await call(`/video-projects/${id}`);
  if (status === "queued" || status === "draft") return { status: "IN_QUEUE" };
  if (status === "rendering") return { status: "IN_PROGRESS" };
  if (status !== "complete") {
    throw new AppError(502, `Magic Hour could not make the video${error?.message ? `: ${error.message}` : ". Try again."}`);
  }
  const url = downloads?.[0]?.url;
  if (!url) throw new AppError(502, "Magic Hour returned no video. Try again.");
  return { status: "COMPLETED", url };
}
