"""Tests run offline: no token is needed and no credits are spent."""

import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))

import generator
from huggingface_hub.errors import HfHubHTTPError, InferenceTimeoutError


@pytest.fixture
def client(monkeypatch, tmp_path):
    """Replace the Hugging Face client; set `result` or `error` to steer it."""
    state = SimpleNamespace(result=b"mp4-bytes", error=None, calls=[])

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        def text_to_video(self, prompt, **kwargs):
            state.calls.append((prompt, kwargs))
            if state.error:
                raise state.error
            return state.result

    monkeypatch.setattr(generator, "InferenceClient", FakeClient)
    monkeypatch.setattr(generator, "OUTPUT_DIR", tmp_path / "outputs")
    monkeypatch.setenv("HF_TOKEN", "hf_test")
    return state


def http_error(status):
    # Skip __init__, whose response argument needs a full httpx response.
    error = HfHubHTTPError.__new__(HfHubHTTPError)
    error.response = SimpleNamespace(status_code=status)
    return error


def test_saves_video_and_passes_settings(client):
    path = generator.generate_video("  a cat  ", negative_prompt="blurry", steps=20, seed=0)
    assert path.suffix == ".mp4"
    assert path.read_bytes() == b"mp4-bytes"
    prompt, kwargs = client.calls[0]
    assert prompt == "a cat"
    assert kwargs["model"] == generator.DEFAULT_MODEL
    assert kwargs["num_inference_steps"] == 20
    assert kwargs["guidance_scale"] is None
    assert kwargs["seed"] == 0
    assert kwargs["extra_body"] == {"negative_prompt": "blurry"}


def test_empty_prompt_makes_no_request(client):
    with pytest.raises(generator.GenerationFailed, match="prompt"):
        generator.generate_video("   ")
    assert client.calls == []


def test_missing_token(client, monkeypatch):
    monkeypatch.delenv("HF_TOKEN")
    with pytest.raises(generator.GenerationFailed, match="HF_TOKEN"):
        generator.generate_video("a cat")


@pytest.mark.parametrize("status, text", [(401, "rejected"), (402, "credits"), (403, "permission"), (429, "Too many")])
def test_http_errors_are_explained(client, status, text):
    client.error = http_error(status)
    with pytest.raises(generator.GenerationFailed, match=text):
        generator.generate_video("a cat")


def test_timeout(client):
    client.error = InferenceTimeoutError("slow")
    with pytest.raises(generator.GenerationFailed, match="timed out"):
        generator.generate_video("a cat")


def test_empty_response(client):
    client.result = b""
    with pytest.raises(generator.GenerationFailed, match="empty"):
        generator.generate_video("a cat")
