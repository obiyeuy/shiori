import { it, expect } from 'vitest';
import { publicationError } from '../../src/lib/server/publish/input.js';
import { PreflightError } from '../../src/lib/server/publish/types.js';

it('never exposes arbitrary PreflightError details while still identifying a definite refusal', () => {
  expect(publicationError(new PreflightError('database statement, secret, or internal detail'))).toEqual({
    status: 422,
    error: '发布确认未通过，请重新核对'
  });
});
it('retains safe known confirmation errors without classifying arbitrary failures as definitely rejected', () => {
  expect(publicationError(new PreflightError('排期状态已变化，请重新核对'))).toEqual({
    status: 422,
    error: '排期状态已变化，请重新核对'
  });
  for (const failure of [new TypeError('internal detail'), new Error('sql details'), null, 'internal detail'])
    expect(publicationError(failure)).toEqual({ status: 503, error: '发布未完成，请查询结果' });
});
