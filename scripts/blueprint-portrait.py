"""
blueprint-portrait.py: turn public/profilepic.jpg into the hero's "Sheet 2"
portrait drawings.

Outputs (written to public/hero/):
  portrait-lines.png   dark theme: white-on-transparent engraving, used as a
                       CSS mask and painted with the theme's ink colour
  portrait-accent.png  dark theme: the tie, painted with the red accent
  portrait-color.webp  light theme: a coloured ink-and-wash sketch

How it works, step by step:
  1. Crop to head + torso and resize to 900 px wide.
  2. Cut the person out of the wall with GrabCut, then fill each row between
     its leftmost and rightmost subject pixel, so the white shirt and collar
     (which look like the wall) are never lost.
  3. Dark theme: "engraving" lines whose thickness follows brightness, bent
     by the smoothed face shape so they wrap around it, plus pencil-sketch
     edges and light cross-hatching in the shadows.
  4. Light theme: edge-preserving smoothing + k-means colour quantising for
     flat washes, with navy ink lines and hatching on top.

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
img = img[int(h * 0.21):, int(w * 0.10):int(w * 0.90)]
W = 900
img = cv2.resize(img, (W, int(img.shape[0] * W / img.shape[1])), interpolation=cv2.INTER_AREA)
H = img.shape[0]
gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

# ---------------------------------------------------------------- 1. subject
mask=np.full((H,W),cv2.GC_PR_BGD,np.uint8)
bg_like=((gray>175)&(hsv[...,1]<55))
lav=((hsv[...,0]>110)&(hsv[...,0]<160)&(hsv[...,1]<90)&(gray>120))
mask[(bg_like|lav)]=cv2.GC_PR_BGD
fg=(gray<90)|((hsv[...,0]<25)&(hsv[...,1]>60)&(gray>60))  # suit/hair or skin
mask[fg]=cv2.GC_PR_FGD
# strong priors: suit centre & face definitely fg; top corners definitely bg
mask[:, :int(W*.04)][bg_like[:, :int(W*.04)]]=cv2.GC_BGD
mask[:, -int(W*.04):][bg_like[:, -int(W*.04):]]=cv2.GC_BGD
mask[:int(H*.05),:]=cv2.GC_BGD
bgd=np.zeros((1,65)); fgd=np.zeros((1,65))
cv2.grabCut(img,mask,None,bgd,fgd,6,cv2.GC_INIT_WITH_MASK)
sub=((mask==cv2.GC_FGD)|(mask==cv2.GC_PR_FGD)).astype(np.uint8)
cnts,_=cv2.findContours(sub,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
cnts=[c for c in cnts if cv2.contourArea(c)>0.005*W*H]; sub=np.zeros_like(sub); cv2.drawContours(sub,cnts,-1,1,-1)
# row fill below shoulders
spans=[(r, np.where(sub[r])[0]) for r in range(H)]
for r,x in spans:
    if len(x): sub[r, x.min():x.max()+1]=1
sub=cv2.morphologyEx(sub,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(9,9)))
sub = sub.astype(np.float32)

# ------------------------------------------------- 2. dark theme engraving
soft=cv2.GaussianBlur(sub,(0,0),1.5)
eq=cv2.createCLAHE(clipLimit=2.5,tileGridSize=(8,8)).apply(gray).astype(np.float32)
# pencil lines
inv=cv2.GaussianBlur(255-eq,(0,0),5)
sk=cv2.divide(eq,255-inv,scale=256).astype(np.float32)
lines=np.clip((238-sk)/95,0,1)**0.85
# fine detail edges
blur=cv2.GaussianBlur(eq,(0,0),1.2)
ed=cv2.Canny(blur.astype(np.uint8),40,110).astype(np.float32)/255
ed=cv2.GaussianBlur(ed,(0,0),0.6)
# tone: bright areas -> more ink (cyanotype positive)
g=cv2.GaussianBlur(gray.astype(np.float32),(0,0),1.0)
loc=cv2.createCLAHE(clipLimit=1.6,tileGridSize=(6,6)).apply(gray).astype(np.float32)
g=0.65*g+0.35*loc
tone=np.clip((g-48)/165,0,1)**1.25
# skin reads best a little brighter, so the face's features carry the drawing
skin=((hsv[...,0]<22)&(hsv[...,1]>45)&(hsv[...,2]>70)).astype(np.float32)
skin=cv2.GaussianBlur(cv2.morphologyEx(skin,cv2.MORPH_OPEN,np.ones((5,5),np.uint8)),(0,0),4)*sub
tone=tone*(1-skin)+np.clip(tone*1.15+0.12,0,1)**0.8*skin
# engraving: contour-following waves; phase displaced by smoothed luminance
disp=cv2.GaussianBlur(eq,(0,0),14)/255
period=6.5
phase=2*np.pi*(yy/period + disp*3.0 + 0.6*np.sin(xx/90))
pat=0.5+0.5*np.cos(phase)           # 1 at line centre
thr=1-(0.04+tone*0.96)                     # brighter -> lower threshold -> thicker line
eng=np.clip((pat-thr)/0.14,0,1)
# second, diagonal set only in mid/dark tones for depth (cross-hatching)
phase2=2*np.pi*((xx+yy)/7.0 + disp*2)
pat2=0.5+0.5*np.cos(phase2)
dark=np.clip((0.45-tone)/0.35,0,1)
x2=np.clip((pat2-0.88)/0.08,0,1)*dark*0.3
alpha=np.maximum.reduce([eng*0.85, lines*0.9, ed*0.8, x2])
alpha=alpha*soft
alpha=np.maximum(alpha, sub*0.07)   # faint wash so no region reads as a hole
outline=cv2.morphologyEx(sub.astype(np.uint8),cv2.MORPH_GRADIENT,np.ones((3,3),np.uint8)).astype(np.float32)
alpha=np.clip(alpha+outline*0.9,0,1)
# tie
red=(((hsv[...,0]<8)|(hsv[...,0]>170))&(hsv[...,1]>120)&(hsv[...,2]>70)).astype(np.uint8)
red=cv2.morphologyEx(red,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
n,lab,st,_=cv2.connectedComponentsWithStats(red)
tie=(lab==1+int(np.argmax(st[1:,cv2.CC_STAT_AREA]))).astype(np.uint8)
tie=cv2.morphologyEx(tie,cv2.MORPH_CLOSE,np.ones((7,7),np.uint8))
ts=cv2.GaussianBlur(tie.astype(np.float32),(0,0),1.2)
tpat=np.clip((pat-0.35)/0.14,0,1)
tol=cv2.morphologyEx(tie,cv2.MORPH_GRADIENT,np.ones((3,3),np.uint8)).astype(np.float32)
accent=np.clip(ts*(0.3+0.6*tpat)+tol,0,1)
alpha=alpha*(1-ts*0.9)

# ------------------------------------------------- 3. light theme colour sketch
# --- flat colour washes
sm=img.copy()
for _ in range(4): sm=cv2.bilateralFilter(sm,9,40,7)
Z=sm.reshape(-1,3).astype(np.float32)
crit=(cv2.TERM_CRITERIA_EPS+cv2.TERM_CRITERIA_MAX_ITER,20,1.0)
_,lab,cent=cv2.kmeans(Z,16,None,crit,3,cv2.KMEANS_PP_CENTERS)
q=cent[lab.flatten()].reshape(img.shape).astype(np.uint8)
q=cv2.medianBlur(q,5)
hsv=cv2.cvtColor(q,cv2.COLOR_BGR2HSV).astype(np.float32)
hsv[...,1]=np.clip(hsv[...,1]*0.95,0,255)
hsv[...,2]=np.clip(hsv[...,2]*0.95+14,0,255)   # lift darks a bit, like a wash
col=cv2.cvtColor(hsv.astype(np.uint8),cv2.COLOR_HSV2BGR).astype(np.float32)
# --- ink lines (navy)
eq=cv2.createCLAHE(clipLimit=2.0,tileGridSize=(8,8)).apply(gray)
inv=cv2.GaussianBlur(255-eq,(0,0),4)
sk=cv2.divide(eq,255-inv,scale=256).astype(np.float32)
lines=np.clip((236-sk)/90,0,1)**1.1
ed=cv2.Canny(cv2.GaussianBlur(gray,(0,0),1.6),35,90).astype(np.float32)/255
ed=cv2.GaussianBlur(ed,(0,0),0.7)*1.4
hat=((((xx+yy).astype(np.int32)%6)==0)).astype(np.float32)
shadow=np.clip((70-cv2.GaussianBlur(gray,(0,0),2).astype(np.float32))/50,0,1)
ink=np.clip(np.maximum.reduce([lines,ed,hat*shadow*0.45]),0,1)
# --- painted fill alpha: subject with a ragged, brushy edge
rng=np.random.default_rng(7)
noise=cv2.GaussianBlur(rng.random((H,W)).astype(np.float32),(0,0),6)
noise=(noise-noise.min())/(noise.max()-noise.min())
dist=cv2.distanceTransform(sub.astype(np.uint8),cv2.DIST_L2,5)
fill=np.clip((dist-1-noise*12)/5,0,1)
# paper shows through in the brightest highlights
v=col.max(axis=2)/255
fill=fill*np.clip(1.15-(v-0.8)*2.2,0.25,1)*0.92
# offset the wash slightly, like loose watercolour
M=np.float32([[1,0,4],[0,1,3]])
colS=cv2.warpAffine(col,M,(W,H),borderMode=cv2.BORDER_REPLICATE)
fillS=cv2.warpAffine(fill,M,(W,H))
inkA=np.clip(ink*cv2.GaussianBlur(sub,(0,0),2)*1.0,0,1)
outline=cv2.morphologyEx(sub.astype(np.uint8),cv2.MORPH_GRADIENT,np.ones((3,3),np.uint8)).astype(np.float32)
inkA=np.clip(inkA+outline*0.85,0,1)
navy=np.array((70,36,22),np.float32)   # BGR of #162446-ish
# composite premultiplied: ink over wash
a=fillS+inkA*(1-fillS)
rgb=(colS*fillS[...,None]*(1-inkA[...,None]) + navy*inkA[...,None]) / np.maximum(a,1e-4)[...,None]
out=np.dstack([np.clip(rgb,0,255),np.clip(a*255,0,255)]).astype(np.uint8)


def save_mask(a, name):
    rgba = np.zeros((H, W, 4), np.uint8)
    rgba[..., :3] = 255
    rgba[..., 3] = (np.clip(a, 0, 1) * 255).astype(np.uint8)
    cv2.imwrite(str(OUT / name), rgba, [cv2.IMWRITE_PNG_COMPRESSION, 9])


save_mask(alpha, "portrait-lines.png")
save_mask(accent, "portrait-accent.png")
cv2.imwrite(str(OUT / "portrait-color.webp"), out, [cv2.IMWRITE_WEBP_QUALITY, 82])
print("wrote", W, "x", H)
