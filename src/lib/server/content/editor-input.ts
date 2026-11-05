export class EditorInputError extends Error {
  constructor(message = '编辑请求格式无效') {
    super(message);
  }
}

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
export function parseDraftPatch(value: unknown): Record<string, unknown> {
  if (!record(value) || Reflect.ownKeys(value).some((key) => typeof key !== 'string')) throw new EditorInputError();
  return value;
}
export function parseEditRevision(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new EditorInputError();
  return value;
}
export type EditRequest =
  | { action: 'save'; patch: Record<string, unknown>; revision: number }
  | { action: 'preview'; body: string }
  | { action: 'snapshot'; revision: number }
  | { action: 'restore'; versionId: string; revision: number };

function fields(input: Record<string, unknown>, allowed: string[]) {
  if (Reflect.ownKeys(input).some((key) => typeof key !== 'string' || !allowed.includes(key)))
    throw new EditorInputError();
}
export function parseEditRequest(value: unknown): EditRequest {
  if (!record(value)) throw new EditorInputError();
  switch (value.action) {
    case 'save':
      fields(value, ['action', 'patch', 'revision']);
      return { action: 'save', patch: parseDraftPatch(value.patch), revision: parseEditRevision(value.revision) };
    case 'preview':
      fields(value, ['action', 'body']);
      if (typeof value.body !== 'string') throw new EditorInputError();
      return { action: 'preview', body: value.body };
    case 'snapshot':
      fields(value, ['action', 'revision']);
      return { action: 'snapshot', revision: parseEditRevision(value.revision) };
    case 'restore':
      fields(value, ['action', 'versionId', 'revision']);
      if (
        typeof value.versionId !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value.versionId)
      )
        throw new EditorInputError();
      return { action: 'restore', versionId: value.versionId, revision: parseEditRevision(value.revision) };
    default:
      throw new EditorInputError('未知操作');
  }
}

const safeErrors = new Set([
  'invalid draft',
  'content type mismatch',
  'content not found',
  '修订已变化，请重新核对',
  '版本不存在',
  '正文超过 1 MiB'
]);
export function editorErrorMessage(error: unknown): string {
  return error instanceof EditorInputError || (error instanceof Error && safeErrors.has(error.message))
    ? error.message
    : '编辑操作失败，请重试';
}
