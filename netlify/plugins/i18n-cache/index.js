// Keeps DeepL translations between Netlify builds, so a post is sent to
// DeepL once, not on every deploy (see scripts/translate.mjs).
//
// Before the build: copies translations saved by earlier builds into
// src/content/i18n, but never over a file that is in the repo (committed
// translations win). After the build: saves the folder for next time.
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const DIR = "src/content/i18n";
const CACHE = ".i18n-cache";

function copyMissing(from, to) {
  if (!existsSync(from)) return 0;
  let n = 0;
  for (const name of readdirSync(from)) {
    const a = join(from, name);
    const b = join(to, name);
    if (statSync(a).isDirectory()) {
      mkdirSync(b, { recursive: true });
      n += copyMissing(a, b);
    } else if (!existsSync(b)) {
      cpSync(a, b);
      n++;
    }
  }
  return n;
}

export const onPreBuild = async ({ utils }) => {
  if (await utils.cache.restore(CACHE)) {
    const n = copyMissing(CACHE, DIR);
    console.log(`[i18n-cache] restored ${n} translation(s) from earlier builds`);
  } else {
    console.log("[i18n-cache] no saved translations yet");
  }
};

export const onPostBuild = async ({ utils }) => {
  if (!existsSync(DIR)) return;
  cpSync(DIR, CACHE, { recursive: true });
  await utils.cache.save(CACHE);
  console.log("[i18n-cache] saved translations for the next build");
};
