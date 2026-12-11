---
title: Media cheat sheet (example, stays a draft)
description: Every kind of file a post can hold, and what it looks like on the site. Open it in the CMS to copy the pattern; it is never published.
date: 2026-12-11
draft: false
status: completed
category: Other
tech:
  - Markdown
tags:
  - example
thumbnail: https://picsum.photos/id/39/1920/1280.webp
github: https://github.com/anuzdev
demo: https://anujkhatri.com.np
designator: ''
attachments:
  - title: Schematic (PDF)
    file: /media/projects/media-demo/sheet.pdf
    note: Rev A
  - title: Gerber files
    file: /media/projects/media-demo/gerbers.zip
    note: 2-layer, JLCPCB format
  - title: Board 3D model
    file: /media/projects/media-demo/board.glb
    note: ''
lang: en
---

This project is a reference. It is a **draft**, so it never appears on the website, but you can open it in the CMS (or preview it locally) to see how each kind of file is written and shown.

## Images

Use the **Image** button. Photos are turned into WebP when you upload them.

![A board render](/media/projects/media-demo/board.webp)

## Video

Short clips: **Media file** button, pick an MP4 or WebM (upload big ones to Cloudflare R2).

![Bring-up test, 3 seconds](/media/projects/media-demo/clip.mp4)

Longer videos: upload to YouTube, then use the **YouTube / Vimeo** button.

![Example YouTube video](https://www.youtube.com/watch?v=aqz-KE-bpKQ)

## Audio

![440 Hz test tone](/media/projects/media-demo/tone.mp3)

## 3D model

GLB or glTF. Drag to turn it, scroll or pinch to zoom. Export boards from KiCad 9 with `kicad-cli pcb export glb`.

![The board in 3D](/media/projects/media-demo/board.glb)

## PDF

Shown inline on a computer, as a card on phones.

![Schematic](/media/projects/media-demo/sheet.pdf)

## Any other file

Anything else becomes a download card.

![Gerber files for JLCPCB](/media/projects/media-demo/gerbers.zip)

## Code

```c
void loop() {
  digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
  delay(500);
}
```

| Part | Value |
| --- | --- |
| R1 | 10 kΩ |
| C1 | 100 nF |
