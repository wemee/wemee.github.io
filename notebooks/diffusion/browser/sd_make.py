"""第 06 堂：同一團雜訊、換一個詞。真的用 sd-turbo 跑，num_inference_steps=1、guidance_scale=0.0。
每組存一張成品（384px）和它的底稿（latent：4 個 64×64，排成 2×2）。用法：sd_make.py <輸出資料夾>"""
import sys, os, torch, numpy as np
from diffusers import AutoPipelineForText2Image
from PIL import Image
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
WHO = {"corgi": "corgi", "astronaut": "astronaut", "robot": "robot", "cat": "cat"}
WHERE = ["on a beach", "in a snowy forest", "on mars", "in a library"]
STYLE = ["photorealistic", "oil painting", "pencil sketch", "pixel art"]
pipe = AutoPipelineForText2Image.from_pretrained("stabilityai/sd-turbo", torch_dtype=torch.float16, variant="fp16").to("mps")
pipe.set_progress_bar_config(disable=True)
print("unet", sum(p.numel() for p in pipe.unet.parameters()), "text", sum(p.numel() for p in pipe.text_encoder.parameters()), "vae", sum(p.numel() for p in pipe.vae.parameters()), flush=True)
def sheet(lat, path):
    a = lat[0].float().cpu().numpy(); a = np.clip((a / 1.6 + 1) / 2, 0, 1)
    g = np.block([[a[0], a[1]], [a[2], a[3]]]); Image.fromarray((g * 255).round().astype(np.uint8)).save(path, quality=82, method=6)
for seed in (0, 1):
    n = torch.randn(1, 4, 64, 64, generator=torch.Generator("cpu").manual_seed(seed)); sheet(n * .5, f"{out}/noise-{seed}.webp")
    for i, w in enumerate(WHO):
        for j, pl in enumerate(WHERE):
            for k, s in enumerate(STYLE):
                key = f"{seed}-{i}{j}{k}"
                if os.path.exists(f"{out}/{key}-latent.webp"): continue  # 被停掉再跑，接著做
                p = f"{'an' if w[0] in 'aeiou' else 'a'} {w} {pl}, {s}"
                lat = pipe(p, num_inference_steps=1, guidance_scale=0.0, generator=torch.Generator("cpu").manual_seed(seed), output_type="latent").images
                with torch.no_grad(): im = pipe.vae.decode(lat / pipe.vae.config.scaling_factor).sample
                im = pipe.image_processor.postprocess(im.detach())[0]
                im.resize((384, 384), Image.LANCZOS).save(f"{out}/{key}.webp", quality=62, method=6)
                sheet(lat, f"{out}/{key}-latent.webp")
                if seed == 0 and i == 0 and j == 0: print(p, lat.std().item(), lat.abs().max().item(), flush=True)
print("done")
