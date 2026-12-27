import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { proxy: { '/api': { target:process.env.VITE_PROXY_TARGET ?? 'http://127.0.0.1:3000' }, '/socket.io': { target:process.env.VITE_PROXY_TARGET ?? 'http://127.0.0.1:3000', ws:true } } },
  test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'], clearMocks: true, exclude:[...configDefaults.exclude,'e2e/**'] },
});
