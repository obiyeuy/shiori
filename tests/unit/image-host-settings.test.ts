import { describe, expect, it } from 'vitest';
import {
  encryptImageHostToken,
  decryptImageHostToken,
  validateImageHost
} from '../../src/lib/server/media/settings.js';

describe('image host settings', () => {
  const secret = 'pguaplbutmeabaaqgvgkkuxornajzvkl';
  it('encrypts the API token and rejects a different session secret', () => {
    const token = 'site-only-upload-token';
    const saved = encryptImageHostToken(token, secret);
    expect(saved).not.toContain(token);
    expect(decryptImageHostToken(saved, secret)).toBe(token);
    expect(() => decryptImageHostToken(saved, 'different-session-secret')).toThrow();
  });
  it('allows configuring another HTTPS Lsky origin and rejects credential-bearing or HTTP endpoints', () => {
    expect(
      validateImageHost({
        uploadUrl: 'https://photos.example.com/api/v1/upload',
        imageHost: 'https://cdn.example.com',
        albumId: 6
      })
    ).toEqual({
      uploadUrl: 'https://photos.example.com/api/v1/upload',
      imageHost: 'https://cdn.example.com',
      albumId: 6
    });
    for (const uploadUrl of [
      'file:///tmp/x',
      'https://x:bad@photos.example.com/api/v1/upload',
      'http://photos.example.com/api/v1/upload'
    ])
      expect(() => validateImageHost({ uploadUrl, imageHost: 'https://cdn.example.com', albumId: 2 })).toThrow();
  });
});
