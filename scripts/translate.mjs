#!/usr/bin/env node
/**
 * translate.mjs: keeps every post and project available in English and
 * Chinese, using the DeepL API. Runs before each build (npm run build), and
 * on its own with `npm run translate`.
 *
 * How it works
 *   - Each file in src/content/{blog,projects} is written in one language:
 *     frontmatter `lang: zh` for Chinese, nothing (or `lang: en`) for English.
 *   - For every other language it writes a translated copy to
 *     src/content/i18n/<lang>/<collection>/<file>.md with the translated
 *     title, description and body. The site reads those copies (src/i18n).
 *   - A copy stores a hash of what it was translated from, so a file is only
 *     sent to DeepL when it is new or has changed. Unchanged files cost nothing.
 *   - A copy with `locked: true` is never overwritten: use it after fixing a
 *     translation by hand.
 *   - Copies whose original was deleted are removed.
 *
 * Setup: create a DeepL API Free key and set it as DEEPL_API_KEY (Netlify:
 * Site configuration → Environment variables; locally: in your shell or a
 * .env file you don't commit). Without a key nothing is translated, the
 * build still succeeds, and untranslated pages show the original text.
 *
 * Saving quota: translated copies made on Netlify are kept between builds
 * by the netlify/plugins/i18n-cache plugin. Running `npm run translate`
 * locally and committing src/content/i18n keeps them forever.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT = join(ROOT, "src/content");
const OUT = join(CONTENT, "i18n");
const COLLECTIONS = ["blog", "projects"];
const LANGS = ["en", "zh"];
// DeepL language codes (source, target)
const DEEPL = {
  en: { source: "EN", target: "EN-US" },
  zh: { source: "ZH", target: "ZH-HANS" },
};
const KEY = process.env.DEEPL_API_KEY?.trim();
// Free keys end in ":fx" and use their own host
const HOST = process.env.DEEPL_API_URL || (KEY?.endsWith(":fx") ? "https://api-free.deepl.com" : "https://api.deepl.com");
const CHECK = process.argv.includes("--check"); // list what would be translated, send nothing

const log = (...a) => console.log("[translate]", ...a);

// ---------------------------------------------------------------- files

function readMd(file) {
  const raw = readFileSync(file, "utf8");
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { data: {}, body: raw };
  return { data: yaml.load(m[1]) ?? {}, body: m[2] };
}

function writeMd(file, data, body) {
  mkdirSync(dirname(file), { recursive: true });
  const fm = yaml.dump(data, { lineWidth: -1, quotingType: '"' }).trimEnd();
  writeFileSync(file, `---\n${fm}\n---\n${body.startsWith("\n") ? "" : "\n"}${body.trimEnd()}\n`);
}

const hashOf = (d, body) =>
  createHash("sha256").update(JSON.stringify([d.title ?? "", d.description ?? "", body])).digest("hex").slice(0, 16);

// ---------------------------------------------------------------- markdown → text units
//
// The body is cut into small units that DeepL translates; everything that
// must survive untouched (code, URLs, markdown markers, HTML) stays outside
// the units or is swapped for an XML placeholder that DeepL leaves alone.

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unesc = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** inline markdown → XML DeepL can carry through; returns [xml, restore()] */
function protectInline(text) {
  const keep = [];
  let s = text;
  // inline code, autolinks, raw HTML tags, bare URLs
  s = s.replace(/`[^`]+`/g, (m) => `\u0000${keep.push(m) - 1}\u0000`);
  s = s.replace(/<[^>\n]+>/g, (m) => `\u0000${keep.push(m) - 1}\u0000`);
  s = s.replace(/https?:\/\/[^\s)\]]+/g, (m) => `\u0000${keep.push(m) - 1}\u0000`);
  // images ![alt](src) and links [text](href): translate the text only
  s = s.replace(/(!?)\[([^\]]*)\]\(([^)]*)\)/g, (_, bang, label, href) => `\u0001${bang}\u0002${keep.push(href) - 1}\u0002${label}\u0003`);
  s = esc(s);
  s = s
    .replace(/\u0000(\d+)\u0000/g, (_, n) => `<x i="${n}"/>`)
    .replace(/\u0001(!?)\u0002(\d+)\u0002([^\u0003]*)\u0003/g, (_, bang, n, label) => `<a k="${bang ? "img" : "a"}" i="${n}">${label}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<i>$2</i>")
    .replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, "$1<i>$2</i>")
    .replace(/~~([^~]+)~~/g, "<s>$1</s>");
  const restore = (out) => {
    let r = out
      .replace(/<x i="(\d+)"\s*\/>/g, (_, n) => `\u0000${n}\u0000`)
      .replace(/<a k="(img|a)" i="(\d+)">([\s\S]*?)<\/a>/g, (_, k, n, label) => `${k === "img" ? "!" : ""}[${label}](\u0000${n}\u0000)`)
      .replace(/<\/?b>/g, "**")
      .replace(/<\/?i>/g, "*")
      .replace(/<\/?s>/g, "~~");
    r = unesc(r);
    return r.replace(/\u0000(\d+)\u0000/g, (_, n) => keep[+n]);
  };
  return [s, restore];
}

/**
 * Splits a markdown body into a template and units. Each unit is
 * { xml, restore } and the template has \u0004<n>\u0004 where unit n goes.
 */
function cut(body) {
  const units = [];
  const unit = (text) => {
    if (!/[\p{L}]/u.test(text)) return text; // nothing to translate (numbers, symbols)
    const [xml, restore] = protectInline(text);
    return `\u0004${units.push({ xml, restore }) - 1}\u0004`;
  };
  const out = [];
  const lines = body.split("\n");
  let para = [];
  const flush = () => {
    if (para.length) out.push(unit(para.join(" ").trim()));
    para = [];
  };
  let fence = null;
  for (const line of lines) {
    if (fence) {
      out.push(line);
      if (line.trim().startsWith(fence)) fence = null;
      continue;
    }
    const f = line.match(/^\s*(```+|~~~+)/);
    if (f) {
      flush();
      fence = f[1];
      out.push(line);
      continue;
    }
    if (!line.trim()) {
      flush();
      out.push(line);
      continue;
    }
    // table row: translate each cell; separator rows stay as they are
    if (/^\s*\|.*\|\s*$/.test(line)) {
      flush();
      if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) out.push(line);
      else
        out.push(
          line.replace(/(?<=\|)([^|]+)(?=\|)/g, (cell) => {
            const t = cell.trim();
            return t ? cell.replace(t, unit(t)) : cell;
          }),
        );
      continue;
    }
    // headings, list items, quotes, task boxes: keep the marker, translate the rest
    const m = line.match(/^(\s*(?:#{1,6}\s+|>\s*(?:[-*+]\s+|\d+[.)]\s+)?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+))(.*)$/);
    if (m) {
      flush();
      out.push(m[1] + unit(m[2]));
      continue;
    }
    // thematic break, HTML block line
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line) || /^\s*</.test(line)) {
      flush();
      out.push(line);
      continue;
    }
    para.push(line.trim());
  }
  flush();
  return { template: out.join("\n"), units };
}

const paste = (template, texts) => template.replace(/\u0004(\d+)\u0004/g, (_, n) => texts[+n]);

// ---------------------------------------------------------------- DeepL

let charsSent = 0;
async function deepl(texts, from, to) {
  const results = [];
  for (let i = 0; i < texts.length; i += 40) {
    const batch = texts.slice(i, i + 40);
    charsSent += batch.reduce((a, t) => a + t.length, 0);
    let res;
    for (let attempt = 0; attempt < 4; attempt++) {
      res = await fetch(`${HOST}/v2/translate`, {
        method: "POST",
        headers: { Authorization: `DeepL-Auth-Key ${KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          text: batch,
          source_lang: DEEPL[from].source,
          target_lang: DEEPL[to].target,
          tag_handling: "xml",
          ignore_tags: ["x"],
          preserve_formatting: true,
        }),
      });
      if (res.status !== 429 && res.status < 500) break;
      await new Promise((r) => setTimeout(r, 1500 * 2 ** attempt));
    }
    if (!res.ok) throw new Error(`DeepL ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json = await res.json();
    results.push(...json.translations.map((t) => t.text));
  }
  return results;
}

async function translateEntry(data, body, from, to) {
  const { template, units } = cut(body);
  const head = [data.title ?? "", data.description ?? ""].map((t) => protectInline(t));
  const xml = [...head.map(([x]) => x), ...units.map((u) => u.xml)];
  const out = await deepl(xml, from, to);
  const title = head[0][1](out[0]);
  const description = head[1][1](out[1]);
  const texts = units.map((u, i) => u.restore(out[i + 2]));
  return { title, description, body: paste(template, texts) };
}

// ---------------------------------------------------------------- main

async function main() {
  const todo = [];
  const wanted = new Set();
  for (const kind of COLLECTIONS) {
    const dir = join(CONTENT, kind);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
      const { data, body } = readMd(join(dir, f));
      const from = data.lang === "zh" ? "zh" : "en";
      const hash = hashOf(data, body);
      for (const to of LANGS) {
        if (to === from) continue;
        const target = join(OUT, to, kind, f);
        wanted.add(target);
        // Drafts aren't published, so don't spend DeepL quota on them while
        // they're still changing. They're translated once draft is off.
        // (An older copy is kept, not deleted.)
        if (data.draft === true) continue;
        if (existsSync(target)) {
          const { data: t } = readMd(target);
          if (t.locked || t.sourceHash === hash) continue;
        }
        todo.push({ kind, f, data, body, from, to, hash, target });
      }
    }
  }

  // remove copies whose original is gone
  for (const to of LANGS)
    for (const kind of COLLECTIONS) {
      const dir = join(OUT, to, kind);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
        const p = join(dir, f);
        if (!wanted.has(p) && !readMd(p).data.locked) {
          rmSync(p);
          log(`removed ${to}/${kind}/${f} (original deleted)`);
        }
      }
    }

  if (!todo.length) return log("all translations are up to date");
  log(`${todo.length} to translate: ${todo.map((t) => `${t.to}/${t.kind}/${basename(t.f, ".md")}`).join(", ")}`);
  if (CHECK) return;
  if (!KEY) return log("DEEPL_API_KEY is not set: skipping. These pages show their original text until it is.");

  log(`using ${HOST.replace(/^https?:\/\//, "")} (${KEY.endsWith(":fx") ? "free" : "pro"} key)`);
  let ok = 0;
  for (const t of todo) {
    try {
      const r = await translateEntry(t.data, t.body, t.from, t.to);
      writeMd(
        t.target,
        {
          title: r.title,
          description: r.description,
          source: `${t.kind}/${t.f}`,
          sourceHash: t.hash,
          sourceLang: t.from,
          translator: "deepl",
          locked: false,
        },
        r.body,
      );
      ok++;
      log(`✓ ${t.to}/${t.kind}/${t.f}`);
    } catch (e) {
      // never fail the build over a translation: the page shows the original
      log(`✗ ${t.to}/${t.kind}/${t.f}: ${e.message}`);
      if (/DeepL 4(03|56)/.test(e.message)) break; // bad key or quota used up: stop trying
    }
  }
  log(`translated ${ok}/${todo.length} (${charsSent.toLocaleString()} characters sent)`);
}

main().catch((e) => {
  log("failed:", e.message);
});
