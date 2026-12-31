import { describe, expect, it } from 'vitest';
import { parseRuntimeConfig } from '../../src/lib/server/config';
import { allowFraming } from '../../src/lib/server/frame-ancestors';

const page = () =>
  new Response('<html></html>', {
    headers: {
      'content-type': 'text/html',
      'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'self'"
    }
  });

describe('frame ancestors', () => {
  it('keeps pages unframeable when nothing is configured', () => {
    const response = allowFraming(page(), []);
    expect(response.headers.get('x-frame-options')).toBe('DENY');
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  it('allows only the configured origins to frame public pages', () => {
    const response = allowFraming(page(), ['http://100.64.0.10:8080']);
    expect(response.headers.has('x-frame-options')).toBe(false);
    expect(response.headers.get('content-security-policy')).toBe(
      "default-src 'self'; frame-ancestors http://100.64.0.10:8080; base-uri 'self'"
    );
  });

  it('keeps non-HTML responses and responses without CSP unframeable when FRAME_ANCESTORS is set', () => {
    const json = allowFraming(
      new Response('{"items":[]}', {
        headers: { 'content-type': 'application/json', 'x-frame-options': 'DENY' }
      }),
      ['http://100.64.0.10:8080']
    );
    expect(json.headers.get('x-frame-options')).toBe('DENY');
    expect(json.headers.get('content-security-policy')).toBeNull();

    const media = allowFraming(
      new Response(new Uint8Array([1, 2, 3]), {
        headers: {
          'content-type': 'image/png',
          'x-frame-options': 'DENY',
          'content-security-policy': "sandbox; default-src 'none'; frame-ancestors 'none'"
        }
      }),
      ['http://100.64.0.10:8080']
    );
    expect(media.headers.get('x-frame-options')).toBe('DENY');
    expect(media.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");

    const htmlNoCsp = allowFraming(
      new Response('<html></html>', {
        headers: { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY' }
      }),
      ['http://100.64.0.10:8080']
    );
    expect(htmlNoCsp.headers.get('x-frame-options')).toBe('DENY');

    const htmlCspWithoutDirective = allowFraming(
      new Response('<html></html>', {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'x-frame-options': 'DENY',
          'content-security-policy': "default-src 'self'"
        }
      }),
      ['http://100.64.0.10:8080']
    );
    expect(htmlCspWithoutDirective.headers.has('x-frame-options')).toBe(false);
    expect(htmlCspWithoutDirective.headers.get('content-security-policy')).toBe(
      "default-src 'self'; frame-ancestors http://100.64.0.10:8080"
    );
  });

  it('parses and validates FRAME_ANCESTORS as origins', () => {
    const base = {
      SESSION_SECRET: 'x'.repeat(32),
      NODE_ENV: 'production',
      PUBLIC_SITE_URL: 'https://example.com',
      TAILSCALE_HTTP: 'true'
    };
    expect(parseRuntimeConfig({ ...base }).frameAncestors).toEqual([]);
    expect(
      parseRuntimeConfig({ ...base, FRAME_ANCESTORS: 'http://100.64.0.10:8080, http://100.64.0.10:8080' })
        .frameAncestors
    ).toEqual(['http://100.64.0.10:8080']);
    expect(() => parseRuntimeConfig({ ...base, FRAME_ANCESTORS: 'http://evil.example' })).toThrow();
    expect(() => parseRuntimeConfig({ ...base, FRAME_ANCESTORS: "'self'; script-src *" })).toThrow();
  });
});
