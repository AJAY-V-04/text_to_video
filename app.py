"""Gradio web interface for the text-to-video generator."""

import gradio as gr
from dotenv import load_dotenv

from generator import DEFAULT_MODEL, MODELS, OUTPUT_DIR, GenerationFailed, generate_video

load_dotenv()

EXAMPLES = [
    "A golden retriever running through shallow surf at sunset, slow motion, cinematic",
    "Aerial view of a misty pine forest at dawn, camera gliding forward",
    "A paper boat floating down a rainy city street, close-up, soft light",
]


def on_generate(prompt, model, negative_prompt, steps, guidance, seed):
    try:
        path = generate_video(
            prompt,
            model=model,
            negative_prompt=negative_prompt,
            # 0 on a slider means "use the model's default"
            steps=int(steps) or None,
            guidance_scale=guidance or None,
            seed=int(seed) if seed is not None else None,
        )
    except GenerationFailed as exc:
        raise gr.Error(str(exc)) from exc
    return str(path)


with gr.Blocks(title="Text to Video") as demo:
    gr.Markdown("# Text to Video\nDescribe a scene and generate a short clip with a Hugging Face model.")
    with gr.Row():
        with gr.Column():
            prompt = gr.Textbox(label="Prompt", lines=4, placeholder="Describe the scene, motion and style")
            model = gr.Dropdown(list(MODELS.items()), value=DEFAULT_MODEL, label="Model")
            with gr.Accordion("Advanced settings", open=False):
                negative = gr.Textbox(label="Negative prompt", placeholder="blurry, distorted, low quality")
                steps = gr.Slider(0, 50, value=0, step=1, label="Inference steps (0 = model default)")
                guidance = gr.Slider(0, 15, value=0, step=0.5, label="Guidance scale (0 = model default)")
                seed = gr.Number(value=None, precision=0, minimum=0, label="Seed (empty = random)")
            button = gr.Button("Generate video", variant="primary")
        with gr.Column():
            video = gr.Video(label="Result", interactive=False)
    gr.Examples(EXAMPLES, inputs=prompt)

    button.click(on_generate, [prompt, model, negative, steps, guidance, seed], video)


if __name__ == "__main__":
    demo.launch(allowed_paths=[str(OUTPUT_DIR)])
