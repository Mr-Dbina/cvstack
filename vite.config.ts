import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Keeps the Host header, because the API builds the Google callback address from it.
  server: { proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: false } } },
  test: { environment: 'node', testTimeout: 30_000 },
});
