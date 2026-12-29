import react from '@astrojs/react';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://ingilizce.github.io',
  integrations: [react()],
  vite: {
    // The voice runs in a module worker and finds its .wasm file by URL.
    worker: { format: 'es' },
    optimizeDeps: { exclude: ['onnxruntime-web'] },
  },
});
