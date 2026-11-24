"""Builds the layered data for the hero spatial scene (a 3-layer "3D photo").

Usage: python spatial_layers.py PHOTO.jpg DEPTH_RAW.png LAMA.onnx OUT_DIR [DEBUG_DIR]
  PHOTO     = hero-showroom-hardwood-floor-st-petersburg-2400.jpg
  DEPTH_RAW = full-res normalized AI depth from ai_depth.py (white = near, no dilation)
  LAMA      = LaMa inpainting model (huggingface.co/Carve/LaMa-ONNX, lama_fp32.onnx)
Writes to OUT_DIR (all 1200x800):
  hero-showroom-mid.jpg  = photo with the NEAR furniture removed (sofa, armchair, table + flowers, chest) and AI-inpainted
  hero-showroom-bg.jpg   = mid plate with the pillars / stands removed too (empty room)
  hero-showroom-depth.png = RGB: R = photo depth (dilated 2px so edge pixels travel with their object),
                            G = mid-plate depth, B = back-plate depth
Layers are sorted by distance so every gap opened by a moving object shows what really sits right behind it.
Needs numpy, opencv-python-headless, onnxruntime<1.20."""
import os
import sys
import numpy as np
import cv2
import onnxruntime as ort

photo_p, depth_p, lama_p, out_dir = sys.argv[1:5]
dbg = sys.argv[5] if len(sys.argv) > 5 else None
W, H = 1200, 800
NEAR_FLOOR = 0.28  # inside NEAR_BOX, floor nearer than this goes with the furniture (catches table legs)

img = cv2.resize(cv2.imread(photo_p, cv2.IMREAD_COLOR), (W, H), interpolation=cv2.INTER_AREA)
dep = cv2.resize(cv2.imread(depth_p, cv2.IMREAD_GRAYSCALE), (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
dep8 = (dep * 255).astype(np.uint8)
k = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))

# Automatic object mask: anything sticking out from the room shell (walls/ceiling/floor vary mostly by row),
# plus the near side of strong depth edges (thin parts like flower stems).
base = np.percentile(dep, 25, axis=1).astype(np.float32)
base = cv2.GaussianBlur(base.reshape(-1, 1), (1, 31), 0).ravel()
fg = (dep - base[:, None]) > 0.09
gx = cv2.Sobel(dep, cv2.CV_32F, 1, 0, ksize=3)
gy = cv2.Sobel(dep, cv2.CV_32F, 0, 1, ksize=3)
fg = fg | ((np.hypot(gx, gy) > 0.12) & (dep > cv2.blur(dep, (9, 9))))
fg = fg.astype(np.uint8) * 255
fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, k(2))
fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, k(4))
n, lab, stats, _ = cv2.connectedComponentsWithStats(fg)
for i in range(1, n):
    if stats[i, cv2.CC_STAT_AREA] < 400:
        fg[lab == i] = 0

# Hand-marked boxes (x0, y0, x1, y1 at 1200x800) for THIS photo, so objects are removed whole (the automatic mask
# misses pillar bases, table legs...). Over-covering floor is harmless: LaMa just repaints floor.
NEAR_BOX = (0, 205, 525, 800)          # armchair, coffee table + flowers, sofa, chest
MID_BOXES = [
    (722, 28, 878, 462),               # big pillar + base + display stand beside it
    (318, 96, 436, 370),               # left pillar
    (226, 258, 334, 350),              # crate of wood samples
]
inb = lambda bx: (lambda m: (m.__setitem__((slice(bx[1], bx[3]), slice(bx[0], bx[2])), True), m)[1])(np.zeros((H, W), bool))
# near furniture = objects inside NEAR_BOX (plus floor there, harmless), but not the far things seen between them:
# the left pillar behind the flowers (depth < 0.24 there), the crate and the left wall.
near = inb(NEAR_BOX) & ((fg > 0) | (dep > NEAR_FLOOR))
behind = (inb(MID_BOXES[1]) & (dep < 0.24)) | (inb(MID_BOXES[2]) & (dep < 0.15)) | (inb((0, 0, 80, 350)) & (dep < 0.2))
near = (near & ~behind).astype(np.uint8) * 255
near = cv2.morphologyEx(near, cv2.MORPH_OPEN, k(2))
near = cv2.morphologyEx(near, cv2.MORPH_CLOSE, k(3))
hole_near = cv2.dilate(near, k(7))
# flowers: thin leaf tips are only partly caught by the mask, so cut a wider margin around them
FLOWER_BOX = (236, 205, 432, 395)
hole_near = cv2.bitwise_or(hole_near, cv2.dilate(cv2.bitwise_and(near, (inb(FLOWER_BOX) * 255).astype(np.uint8)), k(16)))

mid = fg.copy()
for x0, y0, x1, y1 in MID_BOXES:
    mid[y0:y1, x0:x1] = 255
hole_mid = cv2.bitwise_and(cv2.dilate(mid, k(7)), cv2.bitwise_not(hole_near))

sess = ort.InferenceSession(lama_p, providers=["CPUExecutionProvider"])
T = 512


def lama(rgb01, m01):
    out = sess.run(None, {"image": rgb01.transpose(2, 0, 1)[None].astype(np.float32), "mask": m01[None, None].astype(np.float32)})[0][0]
    out = out.transpose(1, 2, 0)
    return out * 255.0 if out.max() <= 1.5 else out


def inpaint(src, hole):
    """LaMa fill: a global pass (whole frame at 512 wide, so big holes see the whole room) blended with
    full-resolution 512 tiles near the hole edges where a tile has enough real context."""
    sh = int(round(H * T / W))
    small = cv2.resize(src, (T, sh), interpolation=cv2.INTER_AREA)[:, :, ::-1].astype(np.float32) / 255.0
    msmall = (cv2.resize(hole, (T, sh), interpolation=cv2.INTER_NEAREST) > 0).astype(np.float32)
    small = np.pad(small, ((0, T - sh), (0, 0), (0, 0)), mode="reflect")
    msmall = np.pad(msmall, ((0, T - sh), (0, 0)))
    glob = lama(small, msmall)[:sh, :, ::-1]
    glob = cv2.resize(np.clip(glob, 0, 255).astype(np.uint8), (W, H), interpolation=cv2.INTER_CUBIC).astype(np.float32)
    acc = np.zeros((H, W, 3), np.float32); wsum = np.zeros((H, W), np.float32)
    r = np.minimum(np.arange(T), np.arange(T)[::-1])
    ramp = np.minimum(r[:, None], r[None, :]).astype(np.float32) + 1
    for ty in sorted(set(list(range(0, H - T, 128)) + [H - T])):
        for tx in sorted(set(list(range(0, W - T, 128)) + [W - T])):
            hm = hole[ty:ty + T, tx:tx + T] > 0
            if not hm.any() or hm.mean() > 0.35:
                continue
            tile = src[ty:ty + T, tx:tx + T][:, :, ::-1].astype(np.float32) / 255.0
            acc[ty:ty + T, tx:tx + T] += lama(tile, hm)[:, :, ::-1] * ramp[:, :, None]
            wsum[ty:ty + T, tx:tx + T] += ramp
    detail = np.where(wsum[:, :, None] > 0, acc / np.maximum(wsum, 1e-6)[:, :, None], glob)
    dist = cv2.distanceTransform((hole > 0).astype(np.uint8), cv2.DIST_L2, 5)
    wdet = np.clip(1.0 - (dist - 24.0) / 40.0, 0, 1)[:, :, None] * (wsum > 0)[:, :, None]
    fill = detail * wdet + glob * (1 - wdet)
    out = src.copy()
    sel = hole > 0
    out[sel] = np.clip(fill[sel], 0, 255).astype(np.uint8)
    return out


plate_mid = inpaint(img, hole_near)
plate_bg = inpaint(plate_mid, hole_mid)
dep_mid = cv2.GaussianBlur(cv2.inpaint(dep8, hole_near, 9, cv2.INPAINT_TELEA), (0, 0), 1.5)
dep_bg = cv2.GaussianBlur(cv2.inpaint(dep8, cv2.bitwise_or(hole_near, hole_mid), 9, cv2.INPAINT_TELEA), (0, 0), 1.5)
dep_front = cv2.GaussianBlur(cv2.dilate(dep8, k(2)), (0, 0), 0.8)

os.makedirs(out_dir, exist_ok=True)
jpg = [cv2.IMWRITE_JPEG_QUALITY, 82, cv2.IMWRITE_JPEG_PROGRESSIVE, 1]
cv2.imwrite(os.path.join(out_dir, "hero-showroom-mid.jpg"), plate_mid, jpg)
cv2.imwrite(os.path.join(out_dir, "hero-showroom-bg.jpg"), plate_bg, jpg)
cv2.imwrite(os.path.join(out_dir, "hero-showroom-depth.png"), np.dstack([dep_bg, dep_mid, dep_front]),  # BGR order
            [cv2.IMWRITE_PNG_COMPRESSION, 9])
if dbg:
    os.makedirs(dbg, exist_ok=True)
    over = img.copy()
    over[hole_near > 0] = (0.4 * over[hole_near > 0] + [0, 0, 150]).astype(np.uint8)
    over[hole_mid > 0] = (0.4 * over[hole_mid > 0] + [150, 0, 0]).astype(np.uint8)
    cv2.imwrite(os.path.join(dbg, "layers_overlay.jpg"), over)
print("ok near", int((hole_near > 0).mean() * 100), "% mid", int((hole_mid > 0).mean() * 100), "%")
