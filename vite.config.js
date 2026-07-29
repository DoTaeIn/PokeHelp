import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative base so the built site works from any host or sub-path
  // (Netlify/Vercel root, GitHub Pages project sub-path, or a local file server).
  base: './',
  build: { outDir: 'dist', target: 'es2020' },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Pochamps — Pokémon Battle Advisor',
        short_name: 'Pochamps',
        description: 'Battle advisor for Pokémon Champions (Singles, Mega). Recommends the best move under hidden information.',
        theme_color: '#0f1420',
        background_color: '#0f1420',
        display: 'standalone',
        icons: [
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        // The bundled JS/CSS/HTML are precached (works fully offline once loaded).
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // Sprites are external; cache them after first view so they work offline too.
            urlPattern: /^https:\/\/play\.pokemonshowdown\.com\/sprites\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'pokemon-sprites',
              expiration: { maxEntries: 3000, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
