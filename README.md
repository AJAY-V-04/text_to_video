# Text to Video

A small web app that turns a text prompt into a short video using open models on
[Hugging Face](https://huggingface.co/models?pipeline_tag=text-to-video).
Generation runs on Hugging Face Inference Providers, so you don't need a GPU.

## Setup

You need Python 3.10 or newer.

```bash
git clone https://github.com/AJAY-V-04/text_to_video.git
cd text_to_video
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env        # Windows: copy .env.example .env
```

Create a token at <https://huggingface.co/settings/tokens> with the
**Make calls to Inference Providers** permission and put it in `.env`:

```
HF_TOKEN=hf_your_token
```

`.env` is ignored by git. Never commit your token.

## Run

```bash
python app.py
```

Open <http://127.0.0.1:7860>, enter a prompt and click **Generate video**.
Videos are also saved in `outputs/`.

## Cost

Each video uses inference credits from the account that owns the token. Check
usage and prices at <https://huggingface.co/settings/billing>. If you host the
app publicly, every visitor spends your credits.

## Models

| Model | Hugging Face ID |
| --- | --- |
| Wan 2.1 1.3B | `Wan-AI/Wan2.1-T2V-1.3B` |
| Wan 2.2 5B (default) | `Wan-AI/Wan2.2-TI2V-5B` |
| Wan 2.2 A14B | `Wan-AI/Wan2.2-T2V-A14B` |
| HunyuanVideo 1.5 | `tencent/HunyuanVideo-1.5` |

To add one, edit `MODELS` in `generator.py`. The model must be served by the
`fal-ai` provider. Some models may ignore some advanced settings.

## Project layout

- `app.py`: web interface
- `generator.py`: Hugging Face call, error handling and saving
- `tests/`: offline tests

## Tests

```bash
pip install pytest
pytest
```
