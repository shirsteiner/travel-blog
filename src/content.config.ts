import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Every trip is a folder in src/content/blog/ holding index.md and its photos.
// The build fails if a post is missing one of the required fields.
const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.md' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      location: z.string(),
      // Where the balloon is tied: right-click a place in Google Maps to copy these
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
      date: z.coerce.date(),
      // Shown instead of the month, for longer stays: "January to May 2026"
      when: z.string().optional(),
      summary: z.string().default(''),
      cover: image(),
      coverAlt: z.string(),
      gallery: z.array(z.object({ src: image(), alt: z.string() })).default([]),
      draft: z.boolean().default(false),
    }),
});

export const collections = { blog };
