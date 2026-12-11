#!/usr/bin/env node
/**
 * copy-cms.mjs: puts the Sveltia CMS app into public/admin/cms/ so the
 * site serves it itself at /admin (see public/admin/index.html).
 *
 * Why copy instead of loading it from a CDN like unpkg?
 *   - The exact version is pinned in package-lock.json, so an update only
 *     happens when you run `npm update @sveltia/cms` and commit the result.
 *   - The main app, which handles your GitHub sign-in, comes from this
 *     site rather than a third-party CDN that could be compromised or go
 *     down. (Sveltia still fetches a few optional helpers, such as fonts and
 *     a transliteration library, from public CDNs; the CMS works without
 *     them.)
 *
 * Runs automatically whenever Astro starts (dev or build), through the
 * small integration in astro.config.mjs, so it works whatever build command
 * the host uses (`astro build` or `npm run build`). The copied files are
 * build output, so public/admin/cms/ is git-ignored.
 */
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// The package doesn't export package.json, so find it on disk.
const pkgDir = join(ROOT, "node_modules/@sveltia/cms");
const from = join(pkgDir, "dist");
const to = join(ROOT, "public/admin/cms");

export function copyCms() {
  if (!existsSync(join(from, "sveltia-cms.js"))) {
    throw new Error("[cms] @sveltia/cms is not installed; run npm install");
  }
  rmSync(to, { recursive: true, force: true });
  // Source maps are 25 MB and only useful when debugging the CMS itself.
  cpSync(from, to, { recursive: true, filter: (src) => !src.endsWith(".map") });
  const { version } = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
  console.log(`[cms] Sveltia CMS ${version} → public/admin/cms/`);
}

// Run directly: `node scripts/copy-cms.mjs`
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) copyCms();
