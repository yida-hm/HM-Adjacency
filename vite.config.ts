/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build works from any GitHub Pages sub-path (e.g. /HM-Adjacency/).
// `vite build --mode locked` (npm run build:locked) makes one JS file and one CSS file with the fonts and images inside
// them, so scripts/lock-build.mjs can lock the whole app behind the trial password.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  server: { port: 5178 },
  build: mode === 'locked'
    ? {
        assetsInlineLimit: () => true, modulePreload: false, chunkSizeWarningLimit: 2000,
        rolldownOptions: { output: { codeSplitting: false } },
      }
    : {},
  test: { environment: 'node', include: ['src/**/*.test.ts', 'scripts/**/*.test.mjs'] },
}));
