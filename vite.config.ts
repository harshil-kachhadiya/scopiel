import { defineConfig } from 'vite'
import webExtension from 'vite-plugin-web-extension'

const isProd = process.env.NODE_ENV === 'production'

export default defineConfig({
  plugins: [
    webExtension({
      manifest: 'manifest.json',
      watchFilePaths: ['manifest.json'],
      additionalInputs: ['src/admin/index.html', 'src/offscreen/index.html'],
    }),
  ],

  resolve: {
    alias: { '@': '/src' },
  },

  build: {
    outDir:     'dist',
    emptyOutDir: true,
    target:     'esnext',
    sourcemap:  !isProd,          // source maps only in dev
    minify:     isProd ? 'esbuild' : false,
    cssMinify:  isProd,

  },

  // Improve dev server experience
  optimizeDeps: {
    include: ['@supabase/supabase-js', 'fuse.js'],
  },
})
