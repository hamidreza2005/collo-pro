import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // `pnpm dev` runs `wrangler dev` on :8787 for the API.
    proxy: { '/api': 'http://localhost:8787' },
  },
  build: { sourcemap: true },
});
