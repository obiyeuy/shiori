import { describe, expect, it } from 'vitest';
import { shouldTypeHomeTitle } from '../../src/lib/components/public/scene-motion';

describe('scene title motion', () => {
  it('only enables the typing timer for the home scene when motion is allowed', () => {
    expect(shouldTypeHomeTitle('home', false)).toBe(true);
    expect(shouldTypeHomeTitle('home', true)).toBe(false);
    expect(shouldTypeHomeTitle('section', false)).toBe(false);
    expect(shouldTypeHomeTitle('detail', false)).toBe(false);
  });
});
