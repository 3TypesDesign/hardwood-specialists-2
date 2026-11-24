"""AI depth map for the hero photo with Depth Anything V2 Small (ONNX).
Usage: python ai_depth.py MODEL.onnx INPUT.jpg OUT_RAW.png OUT_WEB.png
OUT_RAW = full-res normalized depth (white = near); OUT_WEB = 1200x800 map prepped for parallax
(foreground dilated a little and softened so object edges stay solid while the background stretches)."""
import sys
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter

model, src, out_raw, out_web = sys.argv[1:5]
img = Image.open(src).convert("RGB")
W, H = 1022, 686  # multiples of 14, ~3:2 (higher res = crisper object edges)
x = np.asarray(img.resize((W, H), Image.BICUBIC), dtype=np.float32) / 255.0
x = (x - np.array([0.485, 0.456, 0.406], np.float32)) / np.array([0.229, 0.224, 0.225], np.float32)
x = x.transpose(2, 0, 1)[None]

sess = ort.InferenceSession(model, providers=["CPUExecutionProvider"])
name = sess.get_inputs()[0].name
d = sess.run(None, {name: x})[0].squeeze().astype(np.float32)  # relative inverse depth: larger = nearer
lo, hi = np.percentile(d, 1), np.percentile(d, 99.5)
d = np.clip((d - lo) / (hi - lo), 0, 1)

raw = Image.fromarray((d * 255).astype(np.uint8)).resize(img.size if img.width <= 2400 else (2400, 1600), Image.BICUBIC)
raw.save(out_raw)

web = Image.fromarray((d * 255).astype(np.uint8)).resize((1200, 800), Image.BICUBIC)
web = web.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.0))
web.save(out_web, optimize=True)
print("depth range ok", d.shape, float(d.mean()))
