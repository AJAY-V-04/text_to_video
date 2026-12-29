// Shared helpers for the Vercel functions. Files starting with _ are not routes.
import { createHash, timingSafeEqual } from "node:crypto";

const ROUTER = "https://router.huggingface.co/fal-ai";

// Hugging Face model ID -> fal route
export const MODELS = {
  "Wan-AI/Wan2.1-T2V-1.3B": "fal-ai/wan/v2.1/1.3b/text-to-video",
  "Wan-AI/Wan2.2-TI2V-5B": "fal-ai/wan/v2.2-5b/text-to-video",
  "Wan-AI/Wan2.2-T2V-A14B": "fal-ai/wan/v2.2-a14b/text-to-video",
  "tencent/HunyuanVideo-1.5": "fal-ai/hunyuan-video-v1.5/text-to-video",
};

const MESSAGES = {
  401: "Hugging Face rejected the token. Check HF_TOKEN in Vercel.",
  402: "The Hugging Face account is out of inference credits. Choose a free model, or add credits.",
  403: 'The token lacks the "Make calls to Inference Providers" permission.',
  429: "Too many requests. Wait a moment and try again.",
};

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const digest = (text) => createHash("sha256").update(text).digest();

// Fail with a clear message when a Vercel setting is missing.
export function requireSettings(...names) {
  const missing = names.filter((name) => !process.env[name]?.trim());
  if (missing.length) {
    throw new AppError(500, `Missing in the Vercel project settings: ${missing.join(" and ")}. Add it, then redeploy.`);
  }
}

function checkAccess(password) {
  requireSettings("APP_PASSWORD");
  if (typeof password !== "string" || !timingSafeEqual(digest(password), digest(process.env.APP_PASSWORD))) {
    throw new AppError(401, "Wrong password.");
  }
}

// Validate and trim the prompts of a request.
export function readPrompts({ prompt, negativePrompt }) {
  const clean = (value) => (typeof value === "string" ? value.trim() : "");
  const text = clean(prompt);
  if (!text) throw new AppError(400, "Enter a prompt first.");
  if (text.length > 2000) throw new AppError(400, "The prompt is too long (2000 characters at most).");
  return { prompt: text, negativePrompt: clean(negativePrompt).slice(0, 2000) };
}

// Call the Hugging Face router. `path` starts with a slash.
export async function callRouter(path, body) {
  requireSettings("HF_TOKEN");
  const response = await fetch(`${ROUTER}${path}?_subdomain=queue`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${process.env.HF_TOKEN.trim()}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    console.error("Router error", response.status, (await response.text()).slice(0, 500));
    throw new AppError(502, MESSAGES[response.status] ?? `Generation failed (error ${response.status}).`);
  }
  return response.json();
}

// Wrap a handler: parse JSON, check the password, turn errors into JSON.
export function handle(action) {
  return async (request) => {
    try {
      const input = await request.json().catch(() => null);
      if (!input || typeof input !== "object") throw new AppError(400, "Invalid request.");
      checkAccess(input.password);
      const result = await action(input);
      return result instanceof Response ? result : Response.json(result);
    } catch (error) {
      if (error instanceof AppError) {
        return Response.json({ error: error.message }, { status: error.status });
      }
      console.error(error);
      return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
    }
  };
}
