"""
blueprint-portrait.py: turn public/profilepic.jpg into blueprint line-art
masks for the hero's "Sheet 2" portrait.

Outputs (both are white-on-transparent PNGs used as CSS mask-image, so the
page can paint them in any theme colour):
  public/hero/portrait-lines.png   pencil-sketch edges + light hatching
  public/hero/portrait-accent.png  the red tie, for the drawing's one red accent

Run once after changing the photo:
  pip install opencv-python-headless numpy
  python3 scripts/blueprint-portrait.py
"""
import cv2
import numpy as np
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "public" / "profilepic.jpg"
OUT = ROOT / "public" / "hero"
OUT.mkdir(parents=True, exist_ok=True)

img = cv2.imread(str(SRC))
h, w = img.shape[:2]
# Crop to head + torso (fractions of the original frame)
x0, x1 = int(w * 0.10), int(w * 0.90)
y0, y1 = int(h * 0.21), h
img = img[y0:y1, x0:x1]
W = 760
img = cv2.resize(img, (W, int(img.shape[0] * W / img.shape[1])), interpolation=cv2.INTER_AREA)
H = img.shape[0]

gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)

# --- Subject mask: flood the light, low-saturation wall from the edges ----
bg_like = ((gray > 180) & (hsv[..., 1] < 50)).astype(np.uint8)
# the lavender skirting at the bottom also counts as background
lav = ((hsv[..., 0] > 110) & (hsv[..., 0] < 160) & (hsv[..., 1] < 90) & (gray > 120)).astype(np.uint8)
bg_like = cv2.bitwise_or(bg_like, lav)
bg_like = cv2.morphologyEx(bg_like, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
n, labels = cv2.connectedComponents(bg_like)
edge_labels = set(np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]])))
edge_labels.discard(0)
bg = np.isin(labels, list(edge_labels)).astype(np.uint8)
subject = 1 - bg
# keep the big blobs (head + body), fill holes, soften
subject = cv2.morphologyEx(subject, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
# drop the thin horizontal wall rail that touches the shoulders
subject = cv2.morphologyEx(subject, cv2.MORPH_OPEN, np.ones((41, 1), np.uint8))
cnts, _ = cv2.findContours(subject, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
cnts = [c for c in cnts if cv2.contourArea(c) > 0.01 * W * H]
subject = np.zeros_like(subject)
cv2.drawContours(subject, cnts, -1, 1, -1)
# the white shirt between the lapels reads as "wall"; close it up with a
# vertical closing so the V-neck becomes part of the subject
subject = cv2.morphologyEx(subject, cv2.MORPH_CLOSE, np.ones((1, 45), np.uint8))
subject = cv2.morphologyEx(subject, cv2.MORPH_OPEN, np.ones((41, 1), np.uint8))
subject = cv2.morphologyEx(subject, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
subject = cv2.erode(subject, np.ones((3, 3), np.uint8))
soft = cv2.GaussianBlur(subject.astype(np.float32), (9, 9), 0)

# --- Pencil sketch (colour dodge) ----------------------------------------
eq = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)
inv_blur = cv2.GaussianBlur(255 - eq, (0, 0), 6)
sketch = cv2.divide(eq, 255 - inv_blur, scale=256)  # light = paper, dark = line
lines = np.clip((235 - sketch.astype(np.float32)) / 120.0, 0, 1)  # 0..1 line strength
lines = lines ** 0.8

# --- Tone: light areas become light ink, like a cyanotype ----------------
# (white ink on blue paper, so the photo reads as a positive, not a negative)
tone = eq.astype(np.float32) / 255.0
tone = np.clip((tone - 0.08) / 0.75, 0, 1) ** 0.95
yy, xx = np.mgrid[0:H, 0:W]
screen = ((yy % 3) == 0).astype(np.float32)          # fine engraving lines
tone_ink = tone * (0.30 + 0.45 * screen)

# --- Hatching in the darker areas (45°, like a drafted section) ----------
hatch = (((xx + yy) % 7) == 0).astype(np.float32)
dark = np.clip((95 - cv2.GaussianBlur(gray, (0, 0), 3).astype(np.float32)) / 70.0, 0, 1)
hatching = hatch * dark * 0.35

# --- Silhouette outline ---------------------------------------------------
outline = cv2.morphologyEx(subject, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)).astype(np.float32)

alpha = np.clip(np.maximum.reduce([lines * 0.95, hatching, tone_ink]) * soft + outline * 0.9, 0, 1)

# --- Red tie: saturated red inside the subject ----------------------------
red = (((hsv[..., 0] < 8) | (hsv[..., 0] > 170)) & (hsv[..., 1] > 120) & (hsv[..., 2] > 70)).astype(np.uint8)
red = cv2.morphologyEx(red, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
n, labels, stats, _ = cv2.connectedComponentsWithStats(red)
tie = np.zeros_like(red)
if n > 1:
    tie = (labels == 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))).astype(np.uint8)
tie_soft = cv2.GaussianBlur(tie.astype(np.float32), (5, 5), 0)
tie_hatch = (((xx - yy) % 5) == 0).astype(np.float32)
tie_outline = cv2.morphologyEx(tie, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)).astype(np.float32)
accent = np.clip(tie_soft * (0.35 + 0.5 * tie_hatch) + tie_outline, 0, 1)
alpha = alpha * (1 - tie_soft * 0.85)  # the tie is drawn by the accent layer


def save(a, name):
    rgba = np.zeros((H, W, 4), np.uint8)
    rgba[..., :3] = 255
    rgba[..., 3] = (a * 255).astype(np.uint8)
    cv2.imwrite(str(OUT / name), rgba, [cv2.IMWRITE_PNG_COMPRESSION, 9])


save(alpha, "portrait-lines.png")
save(accent, "portrait-accent.png")
print("wrote", W, "x", H)
