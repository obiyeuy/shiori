import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { createHash } from 'node:crypto';
import { publicThemeScript, workspaceThemeScript } from './src/lib/components/ui/theme-scripts.js';

/** @param {string} body */
const scriptHash = (body) =>
  /** @type {`sha256-${string}`} */ (`sha256-${createHash('sha256').update(body).digest('base64')}`);

export default {
  preprocess: vitePreprocess(),
  kit: {
    outDir: process.env.SITE_VERIFY_ROOT ? `${process.env.SITE_VERIFY_ROOT}/kit` : '.svelte-kit',
    adapter: adapter({ out: process.env.SITE_VERIFY_ROOT ? `${process.env.SITE_VERIFY_ROOT}/app` : 'build' }),
    // SvelteKit adds a per-request nonce for its own hydration script. Inline theme scripts are
    // allowed by hash; Giscus is the only third-party script and frame.
    csp: {
      mode: 'auto',
      directives: {
        'default-src': ['self'],
        'script-src': [
          'self',
          'unsafe-hashes',
          scriptHash('this.__e=event'),
          scriptHash(workspaceThemeScript),
          scriptHash(publicThemeScript),
          'https://giscus.app'
        ],
        // Svelte style: directives, KaTeX and Mermaid write inline styles.
        'style-src': ['self', 'unsafe-inline'],
        'img-src': ['self', 'data:', 'blob:', 'https:'],
        'font-src': ['self', 'data:'],
        'media-src': ['self', 'blob:'],
        'connect-src': ['self'],
        'worker-src': ['self', 'blob:'],
        'frame-src': ['https://giscus.app'],
        'object-src': ['none'],
        'base-uri': ['self'],
        // GitHub OAuth login redirects the form submission to github.com.
        'form-action': ['self', 'https://github.com'],
        'frame-ancestors': ['none']
      }
    }
  }
};
