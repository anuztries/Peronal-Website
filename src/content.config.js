import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    draft: z.boolean().default(false),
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
  }),
});

export const collections = { blog, projects };