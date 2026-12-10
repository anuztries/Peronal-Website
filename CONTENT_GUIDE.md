# Writing and publishing (the CMS)

Open **https://anujkhatri.com.np/admin** (or `/admin` on the Netlify test
site) on any laptop or phone. Everything below happens in the browser. No
VS Code, no terminal and no Git commands.

> First time on a new device? Sign in (see `docs/CMS_SETUP.md`, step 1). If
> you use Cloudflare R2 for big files, also paste the R2 secret key once in
> the CMS settings on that device (step 3).

## What happens when you press Save

```
You press Save in /admin
   → the CMS makes a commit in the GitHub repo (content/… or public/media/…)
   → the host sees the new commit and rebuilds the site (~1–2 min)
       → new/changed posts are machine-translated (DeepL) for the other language
   → the live site shows the change
```

Each Save is one commit, and so one rebuild. That's why finishing a draft
in one sitting is kinder to the free build limits than saving every
sentence. Netlify's free plan allows about 20 publishes a month; Cloudflare
allows far more (see the recommendation report).

## Write a new project or post

1. **Projects** or **Writing** → **New**.
2. Fill in the form: title, summary, date, tags. Projects also have status,
   category, tech, a thumbnail, and source/demo links.
3. Write in the editor. Formatting buttons work like a word processor; the
   **Markdown** switch shows the raw text if you prefer typing it.
4. Leave **Draft** switched on and press **Save** as often as you like.
5. When it's ready: switch **Draft** off and **Save**. It's live a couple of
   minutes later.

**Unpublish:** switch Draft back on and Save. The page disappears from the
site on the next build (the file stays, so you can republish any time).

**Edit:** open the entry, change it, Save. **Delete:** the ⋯ menu in the
entry.

The web address comes from the date and title when you first save, e.g.
`/projects/2026-12-10-my-new-board`. It doesn't change if you edit the
title later, so links people shared keep working.

### Drafts are hidden, not secret

A draft never appears on the website. But the repository is **public**, so
anyone who looks at it on GitHub can read draft files, and any file you
upload to `public/media` or R2 has a public URL. If that bothers you, make
the repository private (GitHub → Settings → General → Danger Zone → Change
visibility). Netlify and Cloudflare build private repos for free.

## Images and files

There are two places a file can live. The CMS asks which when you pick a
file:

| Use | For | Why |
| --- | --- | --- |
| **Repository** (the default) | Photos, screenshots, diagrams, PCB renders | Converted to WebP and resized when you upload them, so they're small. Kept with the post. |
| **Cloudflare R2** | Videos, audio, 3D models, PDFs, ZIPs, KiCad/Gerber/STEP files, anything over ~5 MB | Git is made for text. Big files make the repo slow, and GitHub rejects files over 100 MB. R2 serves them for free. |

### Putting media inside the text

Use the editor's **Insert** menu (the **+** button):

| Button | Pick | Shows on the site as |
| --- | --- | --- |
| **Image** | JPG, PNG, WebP, GIF, SVG | The picture (with an optional caption) |
| **Media file** | MP4/WebM | A video player |
| | MP3/M4A/OGG/WAV | An audio player |
| | GLB/glTF | An interactive 3D viewer: drag to turn, pinch or scroll to zoom, AR on phones |
| | PDF | Embedded viewer on computers, an Open/Download card on phones |
| | Anything else (ZIP, KiCad, STEP, HEX…) | A download card |
| **YouTube / Vimeo** | Paste the normal video link | An embedded player (privacy mode, no tracking cookies until played) |
| **Code block** | Pick a language | Highlighted code |
| **Table** | | A table |

Behind the scenes every one of these is the same Markdown,
`![caption](file)`, and the site picks the player from the file extension.
So you can also type that by hand, in Obsidian or anywhere else.

**Which formats?** For video, use MP4 (H.264) for clips under a minute, and
put anything longer on YouTube. For 3D, browsers need GLB: export it from
KiCad 9 (`kicad-cli pcb export glb board.kicad_pcb`), Fusion, FreeCAD or
Blender. STL and STEP can't be shown in a browser, so attach those for
download and add a GLB copy for the preview. For schematics, export a PDF or
SVG for people to look at, and attach the KiCad files for people to download.

### The Files panel (downloads)

Each project and post has a **Files** list in the form: add a name, pick a
file, add an optional note (like "Rev B, 2-layer"). They appear as a "Files"
section under the write-up, with Open/Download buttons. Use it for the
things people want to take away: Gerbers, the KiCad project, firmware, the
datasheet.

### Limits

- Repository images: up to 10 MB each before conversion.
- R2 files: up to 300 MB each; 10 GB in total on R2's free tier.
- For a worked example of every type, open the project
  **"Media cheat sheet (example, stays a draft)"** in the CMS.

## Writing in Chinese

Set **Written in → 中文**. The English version is made by DeepL when the site
builds. Every post exists in both languages automatically. To fix a machine
translation by hand, see `TRANSLATING.md`.

## Using Obsidian as well (optional)

Posts are plain Markdown files, so Obsidian can open them. If you prefer
writing long pieces there:

1. Clone the repo on your laptop and open `src/content` as a vault.
2. In Obsidian → Settings → Files and links: turn **Use [[Wikilinks]] off**,
   set **New link format: Relative path to file**, and store attachments in
   `public/media`. That keeps your links standard Markdown that the site
   understands.
3. Keep `draft: true` in the properties until you publish.
4. Commit and push with the Obsidian Git plugin, or open the draft in the
   CMS later and publish from there.

Use the CMS for anything with big media, and when you're on your phone.
