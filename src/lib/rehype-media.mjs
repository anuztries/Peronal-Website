/**
 * rehype-media: one way to insert any file into a post.
 *
 * In Markdown you write every file the way you write an image:
 *
 *   ![A caption](/media/projects/board.webp)        → image (unchanged)
 *   ![Bring-up test](https://media.../clip.mp4)      → video player
 *   ![Fan noise](https://media.../fan.mp3)           → audio player
 *   ![Enclosure](https://media.../case.glb)          → interactive 3D viewer
 *   ![Schematic](https://media.../schematic.pdf)     → PDF viewer + download
 *   ![Gerbers](https://media.../gerbers.zip)         → download card
 *   ![Demo](https://www.youtube.com/watch?v=…)       → YouTube player
 *
 * The CMS's "Media file" and "YouTube / Vimeo" buttons write exactly this.
 * It is ordinary Markdown, so Obsidian and GitHub show it as a link or a
 * broken image instead of failing, and the files stay portable.
 *
 * This runs at build time (Astro's Markdown pipeline, see astro.config.mjs)
 * on the HTML tree (hast), after raw HTML in the Markdown has been parsed,
 * so it also sees <img> inside the CMS's captioned <figure> blocks.
 */

export const KINDS = {
  image: ["jpg", "jpeg", "png", "webp", "avif", "gif", "svg"],
  video: ["mp4", "m4v", "webm", "mov"],
  audio: ["mp3", "m4a", "aac", "ogg", "oga", "opus", "wav", "flac"],
  model: ["glb", "gltf"],
  pdf: ["pdf"],
};

/** Lower-case extension of a URL or path, ignoring ?query and #hash. */
export function extOf(src) {
  const path = String(src).split(/[?#]/)[0];
  const m = path.match(/\.([a-z0-9_]+)$/i);
  return m ? m[1].toLowerCase() : "";
}

/** The file name at the end of a URL or path, decoded. */
export function fileNameOf(src) {
  const last = String(src).split(/[?#]/)[0].split("/").pop() || "file";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** YouTube or Vimeo URL → privacy-friendly embed URL, else null. */
export function videoEmbed(src) {
  let url;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\./, "");
  let id = null;
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else id = url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{6,})/)?.[1] ?? null;
  } else if (host === "youtu.be") {
    id = url.pathname.slice(1).split("/")[0] || null;
  }
  if (id && /^[\w-]{6,}$/.test(id)) {
    const t = Number.parseInt(url.searchParams.get("t") ?? url.searchParams.get("start") ?? "", 10);
    return { provider: "youtube", src: `https://www.youtube-nocookie.com/embed/${id}${t > 0 ? `?start=${t}` : ""}` };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const vid = url.pathname.match(/(\d{6,})/)?.[1];
    if (vid) return { provider: "vimeo", src: `https://player.vimeo.com/video/${vid}?dnt=1` };
  }
  return null;
}

/** What kind of block a file becomes: image, video, audio, model, pdf, embed or file. */
export function kindOf(src) {
  if (videoEmbed(src)) return "embed";
  const ext = extOf(src);
  for (const [kind, exts] of Object.entries(KINDS)) if (exts.includes(ext)) return kind;
  return "file";
}

// ------------------------------------------------------------ hast helpers

const h = (tagName, properties = {}, children = []) => ({ type: "element", tagName, properties, children });
const text = (value) => ({ type: "text", value });

function textContent(node) {
  if (node.type === "text") return node.value;
  return (node.children ?? []).map(textContent).join("");
}

const isBlank = (n) => (n.type === "text" && !n.value.trim()) || n.type === "comment";
const isBreak = (n) => n.type === "element" && n.tagName === "br";

function caption(label, extra = []) {
  return label || extra.length ? [h("figcaption", {}, [...(label ? [text(label)] : []), ...extra])] : [];
}

function downloadLink(src, label = "Download") {
  return h("a", { href: src, download: "", className: ["md-media-dl"] }, [text(label)]);
}

/** The block that replaces ![alt](src) for a given kind. */
export function render(kind, src, alt) {
  const name = fileNameOf(src);
  const ext = extOf(src).toUpperCase();
  switch (kind) {
    case "video":
      return h("figure", { className: ["md-media", "md-video"] }, [
        // preload=metadata: only the first frames and duration, not the whole file
        h("video", { src, controls: true, preload: "metadata", playsInline: true }, [
          text("Your browser can't play this video. "),
          downloadLink(src),
        ]),
        ...caption(alt),
      ]);
    case "audio":
      return h("figure", { className: ["md-media", "md-audio"] }, [
        h("audio", { src, controls: true, preload: "metadata" }, [downloadLink(src)]),
        ...caption(alt),
      ]);
    case "embed": {
      const { provider, src: embed } = videoEmbed(src);
      return h("figure", { className: ["md-media", "md-embed", `md-embed--${provider}`] }, [
        h("div", { className: ["md-embed-frame"] }, [
          h("iframe", {
            src: embed,
            title: alt || (provider === "youtube" ? "YouTube video" : "Vimeo video"),
            loading: "lazy",
            allow: "accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen",
            allowFullScreen: true,
            referrerPolicy: "strict-origin-when-cross-origin",
          }),
        ]),
        ...caption(alt),
      ]);
    }
    case "model":
      return h("figure", { className: ["md-media", "md-model"] }, [
        // <model-viewer> is loaded only on pages that have one (src/scripts/media.ts).
        // touch-action pan-y: a vertical swipe still scrolls the page on phones,
        // a sideways drag turns the model.
        h(
          "model-viewer",
          {
            // custom element: attribute names are written as-is
            src,
            alt: alt || `3D model: ${name}`,
            "camera-controls": true,
            "touch-action": "pan-y",
            "interaction-prompt": "auto",
            "shadow-intensity": "0.6",
            exposure: "1",
            ar: true,
            loading: "lazy",
          },
          [h("div", { slot: "poster", className: ["md-model-poster"] }, [text("Loading 3D model…")])],
        ),
        ...caption(alt, [text(" "), downloadLink(src, `Download ${ext}`)]),
      ]);
    case "pdf":
      return h("figure", { className: ["md-media", "md-pdf"] }, [
        // Shown on large screens only (CSS); phones get the card below,
        // because mobile browsers don't embed PDFs reliably.
        h("object", { data: src, type: "application/pdf", className: ["md-pdf-frame"], ariaLabel: alt || name }, []),
        fileCard(src, alt, "PDF", true),
      ]);
    default:
      return fileCard(src, alt, ext || "FILE", false);
  }
}

function fileCard(src, alt, ext, viewable) {
  return h("div", { className: ["md-file"] }, [
    h("span", { className: ["md-file-ext"], ariaHidden: "true" }, [text(ext.slice(0, 5))]),
    h("span", { className: ["md-file-body"] }, [
      h("span", { className: ["md-file-name"] }, [text(alt || fileNameOf(src))]),
      ...(alt ? [h("span", { className: ["md-file-meta"] }, [text(fileNameOf(src))])] : []),
    ]),
    h("span", { className: ["md-file-actions"] }, [
      ...(viewable ? [h("a", { href: src, target: "_blank", rel: "noopener" }, [text("Open")])] : []),
      h("a", { href: src, download: "" }, [text("Download")]),
    ]),
  ]);
}

// ------------------------------------------------------------ the plugin

/**
 * Is this paragraph (or figure) just one non-image media <img>, maybe with a
 * caption? Returns { img, captionText } or null.
 */
function soleMedia(node) {
  const kids = node.children.filter((c) => !isBlank(c) && !isBreak(c));
  if (node.tagName === "p" && kids.length === 1 && kids[0].tagName === "img") return { img: kids[0], cap: null };
  if (node.tagName === "figure") {
    const img = kids.find((c) => c.tagName === "img");
    const fc = kids.find((c) => c.tagName === "figcaption");
    if (img && kids.length <= 2 && (kids.length === 1 || fc)) return { img, cap: fc ? textContent(fc).trim() : null };
  }
  return null;
}

export default function rehypeMedia() {
  return (tree) => {
    const walk = (parent) => {
      if (!parent.children) return;
      for (let i = 0; i < parent.children.length; i++) {
        const node = parent.children[i];
        if (node.type !== "element") continue;

        // Whole-block media: replace the <p> / <figure> with the player.
        if (node.tagName === "p" || node.tagName === "figure") {
          const hit = soleMedia(node);
          if (hit) {
            const src = String(hit.img.properties?.src ?? "");
            const kind = kindOf(src);
            if (kind !== "image") {
              const alt = hit.cap ?? String(hit.img.properties?.alt ?? "").trim();
              parent.children[i] = render(kind, src, alt);
              continue;
            }
          }
        }

        // Media inside running text: a plain link, since a player can't sit
        // in the middle of a sentence.
        if (node.tagName === "img") {
          const src = String(node.properties?.src ?? "");
          const kind = kindOf(src);
          if (kind !== "image") {
            const alt = String(node.properties?.alt ?? "").trim();
            parent.children[i] = h("a", { href: src, ...(kind === "file" ? { download: "" } : {}) }, [
              text(alt || fileNameOf(src)),
            ]);
            continue;
          }
          // Real images: don't download them until they're near the screen.
          node.properties.loading ??= "lazy";
          node.properties.decoding ??= "async";
        }

        walk(node);
      }
    };
    walk(tree);
  };
}
