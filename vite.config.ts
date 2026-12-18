import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { APP_DESCRIPTION, APP_NAME } from './src/config.ts';

export default defineConfig({
  // Relative paths work at any address, including username.github.io/repository-name/.
  base: './',
  server: { host: true, port: 5173, watch: { usePolling: true, interval: 500 } },
  plugins: [
    react(),
    {
      name: 'app-name',
      transformIndexHtml: (html) =>
        html.replaceAll('%APP_NAME%', APP_NAME).replaceAll('%APP_DESCRIPTION%', APP_DESCRIPTION),
    },
    VitePWA({
      // "prompt": a new version waits until the user accepts it, so it never interrupts a workout.
      registerType: 'prompt',
      includeAssets: ['icon-180.png'],
      workbox: { globPatterns: ['**/*.{js,css,html,woff2,png,svg,txt}'] },
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        description: APP_DESCRIPTION,
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#0e0f10',
        theme_color: '#0e0f10',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
