import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  // Client source maps off: they made the WebView upload ~5x bigger, and the 1.1 MB map failed to upload.
  plugins: [react(), tailwind(), devvit({ client: { build: { sourcemap: false } } })],
});
