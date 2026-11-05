import type { PublishOptions, WithdrawOptions } from './service.js';
import { PreflightError } from './types.js';

export class PublicationInputError extends Error {
  constructor() {
    super('发布请求格式无效');
  }
}
function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new PublicationInputError();
  const prototype = Object.getPrototypeOf(value);
  if (
    (prototype !== Object.prototype && prototype !== null) ||
    Reflect.ownKeys(value).some((key) => typeof key !== 'string')
  )
    throw new PublicationInputError();
  return value as Record<string, unknown>;
}
function required(input: Record<string, unknown>, keys: string[]) {
  if (keys.some((key) => !Object.hasOwn(input, key))) throw new PublicationInputError();
}
function fields(input: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(input).some((key) => !allowed.includes(key))) throw new PublicationInputError();
}
export function validateOperationKey(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value))
    throw new PublicationInputError();
  return value;
}
function revision(value: unknown, minimum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) throw new PublicationInputError();
  return value;
}
function scheduleConfirmation(value: unknown): number | null {
  return value === null ? null : revision(value, 1);
}
export function validatePublishOptions(value: unknown): void {
  const input = record(value);
  required(input, ['key', 'revision', 'expectedScheduleRevision']);
  validateOperationKey(input.key);
  revision(input.revision, 0);
  scheduleConfirmation(input.expectedScheduleRevision);
  for (const field of ['important', 'keepSchedule'])
    if (input[field] !== undefined && typeof input[field] !== 'boolean') throw new PublicationInputError();
}
export function validateScheduleOptions(value: unknown): void {
  validatePublishOptions(value);
  const input = record(value);
  if (!(input.runAt instanceof Date) || !Number.isFinite(input.runAt.getTime())) throw new PublicationInputError();
}
export function validateWithdrawalOptions(value: unknown): void {
  const input = record(value);
  required(input, ['key', 'expectedPublicVersionId', 'expectedScheduleRevision']);
  validateOperationKey(input.key);
  if (input.expectedPublicVersionId !== null) validateOperationKey(input.expectedPublicVersionId);
  scheduleConfirmation(input.expectedScheduleRevision);
}
function runAt(value: unknown): Date {
  if (typeof value !== 'string') throw new PublicationInputError();
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match) throw new PublicationInputError();
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
  const days = [
    31,
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31
  ];
  const date = new Date(value);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > days[month - 1] ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    Number(match[7] ?? 0) > 23 ||
    Number(match[8] ?? 0) > 59 ||
    !Number.isFinite(date.getTime())
  )
    throw new PublicationInputError();
  return date;
}
export type PublicationRequest =
  | { action: 'publish'; options: PublishOptions }
  | { action: 'schedule'; options: PublishOptions & { runAt: Date } }
  | { action: 'withdraw'; options: WithdrawOptions };
export function parsePublicationRequest(value: unknown): PublicationRequest {
  const input = record(value);
  required(input, ['action']);
  if (input.action === 'withdraw') {
    fields(input, ['action', 'key', 'expectedPublicVersionId', 'expectedScheduleRevision']);
    validateWithdrawalOptions(input);
    return {
      action: 'withdraw',
      options: {
        key: validateOperationKey(input.key),
        expectedPublicVersionId:
          input.expectedPublicVersionId === null ? null : validateOperationKey(input.expectedPublicVersionId),
        expectedScheduleRevision: scheduleConfirmation(input.expectedScheduleRevision)
      }
    };
  }
  if (input.action !== 'publish' && input.action !== 'schedule') throw new PublicationInputError();
  fields(input, ['action', 'key', 'revision', 'expectedScheduleRevision', 'important', 'keepSchedule', 'runAt']);
  validatePublishOptions(input);
  // Preserve the handler's existing field order and false defaults for recorded fingerprints.
  const options: PublishOptions = {
    key: validateOperationKey(input.key),
    revision: revision(input.revision, 0),
    expectedScheduleRevision: scheduleConfirmation(input.expectedScheduleRevision),
    important: input.important === true,
    keepSchedule: input.keepSchedule === true
  };
  if (input.action === 'schedule') return { action: 'schedule', options: { ...options, runAt: runAt(input.runAt) } };
  if (input.runAt !== undefined && input.runAt !== null) runAt(input.runAt);
  return { action: 'publish', options };
}
const safeBusinessErrors = new Set([
  '排期状态已变化，请重新核对',
  '修订已变化，请重新核对',
  '操作键已用于不同请求',
  '排期必须晚于当前时间',
  '已有排期，请使用更新版本或修改时间',
  '公开版本已变化，请重新核对',
  'slug 已占用'
]);
export function publicationError(error: unknown): { status: number; error: string } {
  if (error instanceof PublicationInputError) return { status: 422, error: error.message };
  if (error instanceof PreflightError)
    return { status: 422, error: safeBusinessErrors.has(error.message) ? error.message : '发布确认未通过，请重新核对' };
  if (error instanceof Error && error.message === '内容不存在') return { status: 422, error: '内容不存在' };
  return { status: 503, error: '发布未完成，请查询结果' };
}
