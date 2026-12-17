/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'AlertaAnimal',
        short_name: 'AlertaAnimal',
        description: 'Reportá animales perdidos en tu barrio y ayudá a que vuelvan a casa.',
        lang: 'es-AR',
        start_url: '/',
        display: 'standalone',
        background_color: '#fffaf5',
        theme_color: '#e8590c',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    // Tests never talk to a real Supabase project, even if the developer has an .env.local.
    // The RLS tests (npm run test:db) read the separate TEST project's URL and key from the
    // shell or from the git-ignored local env file for the "test" mode.
    env: {
      ...loadEnv('test', process.cwd(), 'TEST_SUPABASE_'),
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_ANON_KEY: '',
    },
  },
})
