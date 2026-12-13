import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import config from '../../svelte.config.js';
import { publicThemeBootstrap, themeBootstrap } from '../../src/lib/components/ui/theme-bootstrap';
import { publicThemeScript, workspaceThemeScript } from '../../src/lib/components/ui/theme-scripts.js';

const hash = (body: string) => `sha256-${createHash('sha256').update(body).digest('base64')}`;
const scriptBody = (html: string) => html.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');

describe('content security policy', () => {
  const directives = config.kit.csp.directives;

  it('allows the inline theme scripts by exact hash', () => {
    expect(directives['script-src']).toEqual(
      expect.arrayContaining([hash(workspaceThemeScript), hash(publicThemeScript)])
    );
    expect(scriptBody(themeBootstrap)).toBe(workspaceThemeScript);
    expect(scriptBody(publicThemeBootstrap({ accent: 'blue', hue: 200, mode: 'dark', sceneBackground: true }))).toBe(
      publicThemeScript
    );
  });

  it('keeps theme data out of the hashed script body and escapes it', () => {
    const html = publicThemeBootstrap({ accent: '"><script>alert(1)</script>' });
    expect(html).not.toContain('"><script>alert');
    expect(html).toContain('data-public-theme="{&quot;accent&quot;:&quot;\\&quot;&gt;&lt;script&gt;');
  });

  it('blocks framing, plugins and unsafe script sources', () => {
    expect(directives['frame-ancestors']).toEqual(['none']);
    expect(directives['object-src']).toEqual(['none']);
    expect(directives['script-src']).not.toContain('unsafe-inline');
    expect(directives['script-src']).not.toContain('unsafe-eval');
  });
});
