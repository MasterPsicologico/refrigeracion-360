import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vercel serves the app at the domain root. GitHub Pages serves it below
// /refrigeracion-360/, so only the Pages build uses the repository subpath.
export default defineConfig({
  plugins: [react()],
  base: process.env.GITHUB_PAGES === 'true' ? '/refrigeracion-360/' : '/',
});
