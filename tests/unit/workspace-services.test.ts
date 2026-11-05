import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const form = readFileSync('src/lib/components/workspace/ServiceForm.svelte', 'utf8');
const page = readFileSync('src/routes/workspace/services/+page.svelte', 'utf8');

describe('workspace service privacy controls', () => {
  it('has separate private deployment and public presentation fields', () => {
    for (const field of [
      'host',
      'deployment',
      'compose_path',
      'is_public',
      'public_name',
      'public_description',
      'public_url',
      'public_category',
      'sort_order'
    ])
      expect(form).toContain(`name="${field}"`);
  });
  it('labels the public directory separately from the private target', () => {
    expect(page).toContain('公开');
    expect(page).toContain('内部');
  });
});
