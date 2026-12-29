// @ts-check
import { defineConfig } from 'astro/config';

// The site lives at https://shirsteiner.github.io/travel-blog/
// `base` must match the GitHub repo name.
export default defineConfig({
  site: 'https://shirsteiner.github.io',
  base: '/travel-blog',
  devToolbar: { enabled: false },
});
