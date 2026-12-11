// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import rehypeMedia from './src/lib/rehype-media.mjs';
import { copyCms } from './scripts/copy-cms.mjs';

// Puts the Sveltia CMS app into public/admin/cms before Astro collects
// public/, so /admin works with any build command (see scripts/copy-cms.mjs).
const sveltiaCms = {
  name: 'sveltia-cms',
  hooks: { 'astro:config:setup': () => copyCms() },
};

// https://astro.build/config
export default defineConfig({
  integrations: [react(), sveltiaCms],
  markdown: {
    // ![caption](file.mp4 | .mp3 | .glb | .pdf | .zip | YouTube link) → the
    // right player or a download card. See src/lib/rehype-media.mjs.
    rehypePlugins: [rehypeMedia],
  },
});
