# Travel blog

Built with [Astro](https://docs.astro.build), hosted on GitHub Pages.

## Commands

| Command | What it does |
| :-- | :-- |
| `npm run dev` | Preview at http://localhost:4321/travel-blog/ |
| `npm run photos -- lisbon` | Shrink the photos in `photo-inbox/lisbon/`, remove GPS data, and add them to the `lisbon` post |
| `npm run check` | Look for mistakes |
| `npm run build` | Build the site into `dist/` |

## Add a trip

Every folder in `src/content/blog/` becomes a balloon on the globe.

1. Put the trip's original photos in `photo-inbox/trip-name/` (never uploaded).
2. Run `npm run photos -- trip-name`.
3. Create `src/content/blog/trip-name/index.md`:

```md
---
title: Lisbon
location: Portugal
lat: 38.72
lon: -9.14
date: 2026-05-14
summary: Optional line or two for the photo window.
cover: ./photo-one.jpg
coverAlt: What the photo shows
gallery:
  - src: ./photo-two.jpg
    alt: What the photo shows
---

Optional writing. If there is any, the photo window links to it.
```

Add `draft: true` to keep a trip off the live site. The files are still visible in a public repo.

## Change the design

- Colours, fonts and spacing: `src/styles/tokens.css`
- Home page and photo window: `src/styles/home.css`
- Blog name: `src/site.ts`
