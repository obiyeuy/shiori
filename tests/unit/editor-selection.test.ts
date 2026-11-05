import { it, expect } from 'vitest';
import { mapTextOffset } from '../../src/lib/editor/selection';
it('keeps cursors before an upload and shifts following selections by replacement length', () => {
  expect(mapTextOffset('hello TOKEN world', 'hello image world', 3)).toBe(3);
  expect(mapTextOffset('hello TOKEN world', 'hello picture world', 17)).toBe(19);
  expect(mapTextOffset('hello TOKEN world', 'hello picture world', 8)).toBe(13);
});
