"""Text-to-video generation through Hugging Face Inference Providers."""

import os
import uuid
from datetime import datetime
from pathlib import Path

from huggingface_hub import InferenceClient
from huggingface_hub.errors import HfHubHTTPError, InferenceTimeoutError

PROVIDER = "fal-ai"
TIMEOUT_SECONDS = 600
OUTPUT_DIR = Path(__file__).parent / "outputs"

# Label shown in the UI -> Hugging Face model ID
MODELS = {
    "Wan 2.1 1.3B (smallest)": "Wan-AI/Wan2.1-T2V-1.3B",
    "Wan 2.2 5B (balanced)": "Wan-AI/Wan2.2-TI2V-5B",
    "Wan 2.2 A14B (largest Wan)": "Wan-AI/Wan2.2-T2V-A14B",
    "HunyuanVideo 1.5": "tencent/HunyuanVideo-1.5",
}
DEFAULT_MODEL = "Wan-AI/Wan2.2-TI2V-5B"

HTTP_MESSAGES = {
    401: "Hugging Face rejected the token. Check HF_TOKEN.",
    402: "Your Hugging Face account is out of inference credits. "
    "See https://huggingface.co/settings/billing",
    403: 'The token lacks the "Make calls to Inference Providers" permission.',
    429: "Too many requests. Wait a moment and try again.",
}


class GenerationFailed(Exception):
    """A failure whose message can be shown to the user."""


def generate_video(
    prompt: str,
    model: str = DEFAULT_MODEL,
    negative_prompt: str = "",
    steps: int | None = None,
    guidance_scale: float | None = None,
    seed: int | None = None,
) -> Path:
    """Generate a video and return the path of the saved MP4.

    Settings left as None use the model's own defaults.
    """
    prompt = (prompt or "").strip()
    if not prompt:
        raise GenerationFailed("Enter a prompt first.")

    token = os.environ.get("HF_TOKEN", "").strip()
    if not token:
        raise GenerationFailed("HF_TOKEN is not set. Copy .env.example to .env and add your token.")

    # Sent through extra_body because the client types negative_prompt as a
    # list, while the video models expect a plain string.
    negative_prompt = (negative_prompt or "").strip()
    extra_body = {"negative_prompt": negative_prompt} if negative_prompt else None

    client = InferenceClient(provider=PROVIDER, api_key=token, timeout=TIMEOUT_SECONDS)
    try:
        video = client.text_to_video(
            prompt,
            model=model,
            num_inference_steps=steps,
            guidance_scale=guidance_scale,
            seed=seed,
            extra_body=extra_body,
        )
    except InferenceTimeoutError as exc:
        raise GenerationFailed("The request timed out. Try again or pick a smaller model.") from exc
    except HfHubHTTPError as exc:
        status = exc.response.status_code if exc.response is not None else None
        raise GenerationFailed(HTTP_MESSAGES.get(status, f"Generation failed: {exc}")) from exc

    if not video:
        raise GenerationFailed("The provider returned an empty video. Try again.")

    OUTPUT_DIR.mkdir(exist_ok=True)
    path = OUTPUT_DIR / f"{datetime.now():%Y%m%d-%H%M%S}-{uuid.uuid4().hex[:6]}.mp4"
    path.write_bytes(video)
    return path
