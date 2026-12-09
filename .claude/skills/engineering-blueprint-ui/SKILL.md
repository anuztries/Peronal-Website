---
name: engineering-blueprint-ui
description: Build web UI that reads as a real technical drawing sheet (cyanotype blueprint or drafting paper) with frame, zones, title block, orthographic sub-views, dimensions and leader callouts. Use whenever someone asks for a blueprint, engineering-drawing, schematic-sheet, CAD or "Iron Man style" look for a hero, landing page, portfolio or component, even if they only share blueprint reference images.
---

# Engineering blueprint UI

The goal is a page that an engineer would recognise as a drawing sheet, not a
"techy" dashboard with blue glow. Drawings have strict conventions, and the
conventions are what make the look convincing. Glows, scanlines, glassmorphism
and HUD rings belong to a different (holographic) genre; mixing the two is what
makes a design feel off, so leave them out.

## 1. Plan the sheet before writing code

Sketch the layout in ASCII first. A drawing sheet always has:

- **Border frame**: a thick outer line and a thin inner line ~14px inside it,
  with zone references (1-6 across the top and bottom, A-D down the sides).
- **Title block** (bottom right): a ruled table with Title, Drawing, Drawn by,
  Sheet n/N, Rev. Real content only; never invent people or company names.
- **Main view**: one large isometric or exploded view of the subject. This is
  the one bold element on the page.
- **Sub-views**: two or three small orthographic views (top/plan, side
  elevation, a graph) along the bottom, each with a caption underneath.
- **Notes**: a numbered list (notes really are numbered on drawings).
- Optional **identity box** (top left) for a name and role, built like a
  title-block cell.

```
+-1------2------3------4------5------6-+
| [name / role box]          [toggle]  |
| [notes]     MAIN ISOMETRIC VIEW      |
|            (callouts, dims)          |
| [plan] [elevation] [graph] [TITLE BL]|
+--------------------------------------+
```

## 2. Tokens

Use one ink colour on one paper colour, plus a single red for the one thing
you want noticed (the active part, a hover state, the highlighted component).

| Token | Blueprint (dark) | Drafting paper (light) |
|---|---|---|
| `--bp-paper` | `#17428f` | `#f5f7fb` |
| `--bp-ink` | `#ffffff` | `#1b4aa6` |
| `--bp-ink-2` (secondary) | ink at ~70% | ink at ~70% |
| `--bp-ink-3` (grid, hairlines) | ink at ~18% | ink at ~16% |
| `--bp-red` | `#ff5d52` | `#d3302a` |

Grid: a fine 8px grid plus a stronger 40px grid, both from `--bp-ink-3`,
drawn with two `linear-gradient` layers each.

Type: a condensed technical sans for lettering (IBM Plex Sans Condensed works
well), uppercase with 0.12-0.16em tracking, because that is how drafting
lettering looks. A monospace face only for numbers: dimensions, pin numbers,
clocks. Keep sizes small and even; the drawing carries the hierarchy, not
huge type.

## 3. Drawing conventions that sell the look

- **Line weights**: outlines 1.5-2px, hidden lines dashed, centre lines
  dash-dot, dimension and leader lines 1px in `--bp-ink-2`.
- **Dimensions**: extension lines, a dimension line with arrowheads or ticks,
  and a mono number such as `34.00` sitting in a knock-out (paper-coloured
  background) on the line.
- **Leader callouts**: a short angled leader from the feature, then a
  horizontal shelf; the label text sits on the shelf. Give labels a
  `background: var(--bp-paper)` so they knock out the linework behind them.
- **Captions**: under each view, uppercase with an underline, e.g.
  "Side elevation" or "Detail B, front elevation".
- **Numbers mean something**: if you number callouts, use the real thing
  (pin numbers of the package, note order). Do not add 01/02/03 decoration.

## 4. Building the main view

- CSS 3D works well for an exploded isometric: a `perspective` parent, a
  `rotateX(55-60deg) rotateZ(-20deg)` tilt, and boxes built from face
  elements. Animate `transform` only on `preserve-3d` parents; animating
  `opacity` on them flattens the 3D. Fade the faces instead.
- SVG for flat layers (board outline, traces, dimensions). Use
  `pathLength="1"` with `stroke-dasharray: 1` and animate `stroke-dashoffset`
  to "plot" lines in. Avoid `vector-effect: non-scaling-stroke` on those
  paths; it breaks the dash maths in Chromium.
- Interactive callouts (navigation links as part labels) are a strong idea:
  hover turns the part and its trace red and can drive a small graph view.

## 5. Turning a photo into a drawing

To show a person or object as a line drawing, pre-process the image offline
(Python + OpenCV) into transparent white-on-clear PNG masks: an engraving or
hatching pass for tone, a silhouette outline, and an optional accent mask for
one red part. In CSS paint them with `mask: url(...)` and
`background: var(--bp-ink)` so the same files work in both themes. See this
repo's `scripts/blueprint-portrait.py` for a working pipeline.

## 6. Scroll reveals

For a "second sheet" reveal: a tall section (about 240vh) with a sticky
100vh child. Drive one scroll-scrubbed timeline (anime.js `createTimeline` with
`autoplay: onScroll({ target, enter, leave, sync: 0.5 })`, about 22 KB gzipped)
that tweens a plain state object and writes CSS custom properties
(`--e` explode, `--t` transition, `--d` dimension plotting); CSS does the rest
with `calc()`. Skip three.js for line-drawing styles: ~130 KB gzipped plus
WebGL for a look CSS 3D already gives.
Respect `prefers-reduced-motion` by dropping the pin and showing the final
state statically. On phones, drop pinning and reveal by viewport position.

## 7. Quality floor and self-check

- Check both themes, 1280x720, 1440x900, 1920x1080 and a phone width with
  screenshots. Look for labels crossing linework without a knock-out, text
  clipped by the frame, and callouts overflowing the sheet.
- Keyboard focus visible on every interactive callout.
- Only real, verified personal or product information in labels and the
  title block.
- Take inspiration from reference sheets, but do not copy any franchise's
  characters, logos or names.
