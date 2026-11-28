/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the build works from any GitHub Pages sub-path (e.g. /HM-Adjacency/).
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5178 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
