import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'node:fs';
import {defineConfig} from 'vite';
import {galileoPwaBuild} from './src/pwaBuild.ts';

export default defineConfig(() => {
  return {
    plugins: [
      react(), tailwindcss(), galileoPwaBuild(),
      // Existing D1 UI and SQLite seed URLs reference /src/assets directly.
      // Preserve these exact URLs in the production build as well as dev.
      {
        name: 'galileo-copy-referenced-assets',
        apply: 'build',
        closeBundle() {
          const source = path.join(import.meta.dirname, 'src/assets');
          const destination = path.join(import.meta.dirname, 'dist/src/assets');
          if (fs.existsSync(source)) fs.cpSync(source, destination, {recursive: true});
        },
      },
    ],
    build: { manifest: true },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
