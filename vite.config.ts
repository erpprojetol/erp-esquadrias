import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', sourcemap: false, emptyOutDir: true },
  // Em desenvolvimento, `npm run dev:front` encaminha /api para o Worker local (wrangler dev).
  server: { proxy: { '/api': 'http://127.0.0.1:8787' } },
});
