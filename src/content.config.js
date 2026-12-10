import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// Every post and project can say which language it is written in. Leave
// it out for English; write `lang: zh` for a post written in Chinese, and
// it will be translated into English instead (see scripts/translate.mjs).
const lang = z.enum(['en', 'zh']).default('en');

// Files offered for download under a post or project (the "Files" panel).
// `file` is a site path (/media/...) or a full URL (https://media...).
// Edited in the CMS at /admin; see CONTENT_GUIDE.md.
const attachments = z
  .array(
    z.object({
      title: z.string(),
      file: z.string(),
      note: z.string().optional(),
    }),
  )
  .default([]);
const tags = z.array(z.string()).default([]);

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    draft: z.boolean().default(false),
    tags,
    cover: z.string().optional(),
    coverAlt: z.string().optional(),
    attachments,
    lang,
  }),
});


const projects = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    thumbnail: z.string().optional(),
    date: z.coerce.date(),
    draft: z.boolean().default(false),
    tech: z.array(z.string()).optional(),
    github: z.string().optional(),
    demo: z.string().optional(),
    status: z
      .enum(["in progress", "completed", "planned", "archived"])
      .default("planned"),
    designator: z.string().optional(),
    category: z.string().optional(),
    tags,
    attachments,
    lang,
  }),
});

// Generated translations: src/content/i18n/<lang>/<collection>/<id>.md.
// Written by scripts/translate.mjs; only title, description and the body
// are translated, everything else is read from the original.
const translations = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/i18n' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    source: z.string(),
    sourceHash: z.string(),
    sourceLang: z.enum(['en', 'zh']),
    translator: z.string().default('deepl'),
    // true: hand-edited, the translator will never overwrite it
    locked: z.boolean().default(false),
  }),
});

export const collections = { blog, projects, translations };
