import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Keeps the Host header, because the API builds the Google callback address from it.
  server: { proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: false } } },
  // One file at a time, because the connection to the local D1 drops parallel calls when the CPU is busy.
  test: { environment: 'node', testTimeout: 30_000, fileParallelism: false },
});
