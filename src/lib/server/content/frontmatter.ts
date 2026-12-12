import { z } from 'zod';
import type { PublicType } from '../../content/public.js';
import { safePublicUrl } from './validation.js';

export const maxDocumentBytes = 1024 * 1024;
export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function validSlug(value: string): boolean {
  return value.length <= 100 && slugPattern.test(value);
}

// Deliberately a small YAML subset: no objects, tags, aliases, executable types or coercion.
// Quoted strings use YAML single quotes or JSON-compatible double quotes.
function scalar(raw: string): string | boolean | number {
  const value = raw.trim();
  if (value.startsWith('"')) {
    const match = /^"(?:[^"\\]|\\.)*"/.exec(value);
    if (!match || !/^(?:\s*#.*)?$/.test(value.slice(match[0].length))) throw new Error('无效引号字符串');
    const parsed: unknown = JSON.parse(match[0]);
    if (typeof parsed !== 'string') throw new Error('需要字符串');
    return parsed;
  }
  if (value.startsWith("'")) {
    const match = /^'(?:[^']|'')*'/.exec(value);
    if (!match || !/^(?:\s*#.*)?$/.test(value.slice(match[0].length))) throw new Error('无效引号字符串');
    return match[0].slice(1, -1).replace(/''/g, "'");
  }
  const plain = value.replace(/\s+#.*$/, '').trim();
  if (/^[!&*[\]{}>|%@`]/.test(plain) || /:\s/.test(plain) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(plain))
    throw new Error('不支持的 YAML 语法');
  if (plain === 'true' || plain === 'false') return plain === 'true';
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(plain)) {
    const number = Number(plain);
    if (!Number.isFinite(number)) throw new Error('无效数字');
    return number;
  }
  return plain;
}
function inlineArray(raw: string): unknown[] {
  const items: unknown[] = [];
  let start = 1,
    quote = '',
    end = -1;
  for (let i = 1; i < raw.length; i++) {
    const c = raw[i];
    if (quote) {
      if (quote === '"' && c === '\\') i++;
      else if (c === quote) {
        if (quote === "'" && raw[i + 1] === "'") i++;
        else quote = '';
      }
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ',' || c === ']') {
      const piece = raw.slice(start, i).trim();
      if (piece) items.push(scalar(piece));
      else if (c === ',') throw new Error('空数组项');
      start = i + 1;
      if (c === ']') {
        end = i;
        break;
      }
    } else if ('[{}'.includes(c)) throw new Error('不支持嵌套 YAML');
  }
  if (end < 0 || !/^(?:\s*#.*)?$/.test(raw.slice(end + 1))) throw new Error('无效行内数组');
  return items;
}
export function splitFrontmatter(source: string): { attributes: Record<string, unknown>; body: string } {
  if (Buffer.byteLength(source) > maxDocumentBytes) throw new Error('文档超过 1 MiB');
  source = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!/^---\n/.test(source)) return { attributes: {}, body: source };
  const end = /^---[ \t]*$/gm;
  end.lastIndex = 4;
  const close = end.exec(source);
  if (!close) throw new Error('Frontmatter 缺少结束标记');
  const attributes: Record<string, unknown> = Object.create(null);
  let arrayKey: string | undefined;
  for (const line of source.slice(4, close.index).split('\n')) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    if (line.includes('\t')) throw new Error('YAML 不支持制表符缩进');
    const item = /^\s*-\s+(.+)$/.exec(line);
    if (item && arrayKey) {
      (attributes[arrayKey] as unknown[]).push(scalar(item[1]));
      continue;
    }
    const field = /^([a-zA-Z][a-zA-Z0-9]*):(?:[ ]+(.*))?$/.exec(line);
    if (!field || ['__proto__', 'prototype', 'constructor'].includes(field[1])) throw new Error('无效 YAML 字段');
    const [, key, raw = ''] = field;
    if (Object.hasOwn(attributes, key)) throw new Error(`重复字段：${key}`);
    arrayKey = undefined;
    if (!raw.trim()) {
      attributes[key] = [];
      arrayKey = key;
    } else attributes[key] = raw.trim().startsWith('[') ? inlineArray(raw.trim()) : scalar(raw);
  }
  return { attributes, body: source.slice(close.index + close[0].length).replace(/^\n/, '') };
}

const text = z.string().max(10000);
const publicUrl = z
  .string()
  .max(2048)
  .refine((value) => !value || safePublicUrl(value), '无效公开链接');
const toolUrl = z
  .string()
  .max(2048)
  .refine(
    (value) => !value || (safePublicUrl(value, true) && !/^\/(?:clippings|clippings-assets)(\/|$)/i.test(value)),
    '无效工具链接'
  );
const names = z.array(z.string().trim().min(1).max(200)).max(1000);
const date = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(value.slice(0, 10)).toISOString().slice(0, 10) === value.slice(0, 10);
}, '无效 ISO 日期');
export const frontmatterSchema = z
  .object({
    title: text.optional(),
    date: date.optional(),
    updated: date.optional(),
    draft: z.boolean().default(false),
    featured: z.boolean().default(false),
    tags: names.default([]),
    summary: text.optional(),
    cover: text.optional(),
    comments: z.boolean().optional(),
    series: z.string().trim().min(1).max(200).optional(),
    order: z.number().finite().optional(),
    collection: z.union([z.string().trim().min(1).max(200), names]).optional(),
    related: names.default([]),
    aliases: z.array(z.string().refine(validSlug, '无效别名')).max(1000).default([]),
    id: z.string().min(1).max(200).optional(),
    rssId: z.string().min(1).max(500).optional(),
    description: text.optional(),
    projectStatus: z.enum(['in-progress', 'completed', 'paused', 'stopped']).optional(),
    demoUrl: publicUrl.optional(),
    codeUrl: publicUrl.optional(),
    toolStatus: z.enum(['available', 'maintenance', 'unavailable', 'retired']).optional(),
    toolUrl: toolUrl.optional(),
    unavailableReason: text.optional(),
    sourceName: text.optional(),
    sourceUrl: publicUrl.optional(),
    author: text.optional()
  })
  .strict();
export type ContentFrontmatter = z.infer<typeof frontmatterSchema>;
export function parseFrontmatter(source: string, type: PublicType): { attributes: ContentFrontmatter; body: string } {
  const { attributes, body } = splitFrontmatter(source);
  const parsed = frontmatterSchema.parse(attributes);
  parsed.comments ??= ['article', 'note', 'project'].includes(type);
  return { attributes: parsed, body };
}
export function serializeFrontmatter(attributes: Record<string, unknown>, body = ''): string {
  return (
    '---\n' +
    Object.entries(attributes)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
      .join('\n') +
    '\n---\n\n' +
    body +
    '\n'
  );
}
export function inferredDate(slug: string, mtime: Date): string {
  const prefix = /^(\d{4}-\d{2}-\d{2})(?:-|$)/.exec(slug)?.[1];
  return prefix && date.safeParse(prefix).success ? new Date(prefix).toISOString() : mtime.toISOString();
}
