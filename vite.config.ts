import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
export default defineConfig({
  plugins: [sveltekit()],
  build: {
    rollupOptions: {
      // Merge tiny modules with compatible consumers while preserving route/lazy boundaries.
      output: { experimentalMinChunkSize: 16_000 }
    }
  },
  server: { watch: { ignored: ['**/.local/**'] } },
  ...(process.env.SITE_VERIFY_ROOT ? { cacheDir: `${process.env.SITE_VERIFY_ROOT}/vite-cache` } : {})
});
