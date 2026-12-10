// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import rehypeMedia from './src/lib/rehype-media.mjs';

// https://astro.build/config
export default defineConfig({
  integrations: [react()],
  markdown: {
    // ![caption](file.mp4 | .mp3 | .glb | .pdf | .zip | YouTube link) → the
    // right player or a download card. See src/lib/rehype-media.mjs.
    rehypePlugins: [rehypeMedia],
  },
});
