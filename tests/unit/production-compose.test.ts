import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('production Compose logging', () => {
  it('uses json-file defaults without an invalid unlimited-size option', () => {
    const source = readFileSync('ops/compose/production.compose.yaml', 'utf8');
    const logging = source.split('x-logging: &retained-logging\n')[1]?.split('x-application-environment:')[0];
    expect(logging).toContain('driver: json-file');
    expect(logging).not.toMatch(/max-size:/);
  });
});
