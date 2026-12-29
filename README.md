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

## Deploy to Vercel

Vercel can't host the Gradio app, so the repo includes a web page (`public/`) and
two functions (`api/`) that do the same job there.

1. Open <https://vercel.com/new> and import this repository. Keep the default
   build settings.
2. Under **Environment Variables**, add:
   - `HF_TOKEN`: your Hugging Face token
   - `APP_PASSWORD`: a long password of your choice. Visitors must enter it, which
     stops strangers from spending your credits.
   - `MAGICHOUR_API_KEY` (optional): a key from <https://magichour.ai>, for the
     Magic Hour model.
3. Click **Deploy**.

If you change a variable later, redeploy for it to take effect.

## Free models on the Vercel site

**LTX Video** is the site's default. It runs on the public Space
[Lightricks/ltx-video-distilled](https://huggingface.co/spaces/Lightricks/ltx-video-distilled)
and uses the token owner's free daily GPU allowance
([limits](https://huggingface.co/docs/hub/spaces-zerogpu)), not paid credits.
Clips are 3 seconds long. The Space is run by Lightricks, so it can be busy,
change or go offline.

**LTX-2.5 with sound** runs on [Magic Hour](https://magichour.ai) and uses the
credits of the account that owns `MAGICHOUR_API_KEY`. Clips are 3 seconds at
480p, and free videos may have a watermark. If the account has a paid plan or
auto reload, it can spend real money.

## Cost

Apart from the free models above, each video uses inference credits from the account that owns the token. Check
usage and prices at <https://huggingface.co/settings/billing>. If you host the
Gradio app publicly, every visitor spends your credits.

## Models

| Model | Hugging Face ID |
| --- | --- |
| Wan 2.1 1.3B | `Wan-AI/Wan2.1-T2V-1.3B` |
| Wan 2.2 5B (default) | `Wan-AI/Wan2.2-TI2V-5B` |
| Wan 2.2 A14B | `Wan-AI/Wan2.2-T2V-A14B` |
| HunyuanVideo 1.5 | `tencent/HunyuanVideo-1.5` |

To add one, edit `MODELS` in `generator.py`, and for Vercel also `api/_lib.mjs` and
`public/index.html`. The model must be served by the
`fal-ai` provider. Some models may ignore some advanced settings.

## Project layout

- `app.py`: local web interface
- `generator.py`: Hugging Face call, error handling and saving
- `public/`, `api/`, `vercel.json`: the Vercel version
- `tests/`: offline tests

## Tests

```bash
pip install pytest
pytest
node --test tests/api.test.mjs   # Vercel functions, needs Node.js 20+
```
