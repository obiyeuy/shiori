import type { Pool } from 'pg';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const dependencies = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock('$lib/server/db/client', () => ({ getDb: dependencies.getDb }));
vi.mock('$lib/server/content/editor', () => import('../../src/lib/server/content/editor'));
vi.mock('$lib/server/content/repository', () => import('../../src/lib/server/content/repository'));
vi.mock('$lib/server/content/types', () => import('../../src/lib/server/content/types'));
vi.mock('$lib/server/auth/require-owner', () => import('../../src/lib/server/auth/require-owner'));

import { EditorService } from '../../src/lib/server/content/editor';
import { ContentRepository } from '../../src/lib/server/content/repository';
import { actions } from '../../src/routes/workspace/import-export/+page.server';

const database = {} as Pool;
const contentId = '01234567-89ab-4def-8123-456789abcdef';
const createContent = vi.spyOn(ContentRepository.prototype, 'createContent');
const saveDraft = vi.spyOn(ContentRepository.prototype, 'saveDraft');
const importMarkdown = vi.spyOn(EditorService.prototype, 'importMarkdown');

function submission(file?: File, { action = 'import', type = 'article', owner = true } = {}) {
  const form = new FormData();
  form.set('action', action);
  form.set('type', type);
  if (file) form.set('file', file);
  const formData = vi.fn().mockResolvedValue(form);
  const cookies = { set: vi.fn() };
  const event = {
    request: { formData },
    url: new URL('http://localhost/workspace/import-export'),
    cookies,
    locals: { owner: owner ? { id: 'fixture-owner' } : undefined }
  } as unknown as Parameters<NonNullable<typeof actions.default>>[0];
  return { event, formData, cookies };
}

beforeEach(() => {
  vi.clearAllMocks();
  dependencies.getDb.mockReturnValue(database);
  createContent.mockResolvedValue(contentId);
  saveDraft.mockResolvedValue({ revision: 1 });
});

describe('Markdown import action validation', () => {
  it.each([
    { name: 'entry.md', bytes: Buffer.alloc(1024 * 1024 + 1) },
    { name: 'entry.txt', bytes: Buffer.from('# 正文') }
  ])('rejects $name with $bytes.length bytes before reading or accessing storage', async ({ name, bytes }) => {
    const file = new File([bytes], name);
    const read = vi.spyOn(file, 'arrayBuffer');
    const { event } = submission(file);
    await expect(actions.default!(event)).resolves.toMatchObject({
      status: 400,
      data: { error: '仅接受不超过 1 MiB 的 UTF-8 .md' }
    });
    expect(read).not.toHaveBeenCalled();
    expect(dependencies.getDb).not.toHaveBeenCalled();
    expect(importMarkdown).not.toHaveBeenCalled();
    expect(createContent).not.toHaveBeenCalled();
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it('returns a Chinese UTF-8 error without creating a draft for malformed bytes', async () => {
    const { event } = submission(new File([new Uint8Array([0xff])], 'entry.md'));
    await expect(actions.default!(event)).resolves.toMatchObject({
      status: 400,
      data: { error: '文件不是有效的 UTF-8 编码，请转换为 UTF-8 后重试' }
    });
    expect(createContent).not.toHaveBeenCalled();
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'entry.MD', body: '# 中文标题\n\n导入正文' },
    { name: 'boundary.md', body: 'x'.repeat(1024 * 1024) }
  ])('imports valid $name unchanged and redirects to the new draft', async ({ name, body }) => {
    const { event } = submission(new File([body], name));
    await expect(actions.default!(event)).rejects.toMatchObject({
      status: 303,
      location: `/workspace/content/${contentId}/edit`
    });
    expect(createContent).toHaveBeenCalledExactlyOnceWith('article');
    expect(saveDraft).toHaveBeenCalledExactlyOnceWith(
      contentId,
      {
        body,
        ...(name === 'entry.MD' ? { title: '中文标题' } : {}),
        slug: 'draft-01234567'
      },
      0
    );
  });

  it('carries review warnings to the imported draft without putting them in its URL', async () => {
    const { event, cookies } = submission(new File(['---\nunknown: 保留\n---\n正文'], 'entry.md'));
    await expect(actions.default!(event)).rejects.toMatchObject({
      status: 303,
      location: `/workspace/content/${contentId}/edit`
    });
    expect(cookies.set).toHaveBeenCalledWith(
      'content-import',
      JSON.stringify({
        id: contentId,
        warnings: ['导入只建立新草稿；站内媒体引用需要另外核对。', '未解析的元数据已原样保留在正文中。']
      }),
      expect.objectContaining({
        path: `/workspace/content/${contentId}/edit`,
        httpOnly: true,
        sameSite: 'strict',
        maxAge: 300
      })
    );
  });

  it('keeps blank draft creation independent of file validation', async () => {
    const file = new File(['ignored'], 'invalid.txt');
    const read = vi.spyOn(file, 'arrayBuffer');
    const { event } = submission(file, { action: 'create', type: 'note' });
    await expect(actions.default!(event)).rejects.toMatchObject({
      status: 303,
      location: `/workspace/content/${contentId}/edit`
    });
    expect(read).not.toHaveBeenCalled();
    expect(importMarkdown).not.toHaveBeenCalled();
    expect(createContent).toHaveBeenCalledExactlyOnceWith('note');
    expect(saveDraft).toHaveBeenCalledExactlyOnceWith(contentId, { slug: 'draft-01234567', commentsEnabled: true }, 0);
  });

  it('requires an owner before reading the submitted form', async () => {
    const { event, formData } = submission(undefined, { owner: false });
    await expect(actions.default!(event)).rejects.toMatchObject({ status: 401, body: { message: '请先登录' } });
    expect(formData).not.toHaveBeenCalled();
    expect(dependencies.getDb).not.toHaveBeenCalled();
    expect(createContent).not.toHaveBeenCalled();
  });

  it('rejects missing files without storage access', async () => {
    const { event } = submission();
    await expect(actions.default!(event)).resolves.toMatchObject({
      status: 400,
      data: { error: '请选择 Markdown 文件' }
    });
    expect(dependencies.getDb).not.toHaveBeenCalled();
    expect(createContent).not.toHaveBeenCalled();
  });

  it('rejects invalid content types before reading the file', async () => {
    const file = new File(['正文'], 'entry.md');
    const read = vi.spyOn(file, 'arrayBuffer');
    const { event } = submission(file, { type: 'invalid' });
    await expect(actions.default!(event)).resolves.toMatchObject({ status: 400, data: { error: '无效内容类型' } });
    expect(read).not.toHaveBeenCalled();
    expect(dependencies.getDb).not.toHaveBeenCalled();
    expect(createContent).not.toHaveBeenCalled();
  });
});

describe('EditorService Markdown validation', () => {
  it('rejects malformed UTF-8 with a Chinese error before repository writes', async () => {
    await expect(
      new EditorService(database).importMarkdown(Buffer.from([0xff]), 'entry.md', 'article')
    ).rejects.toThrow('文件不是有效的 UTF-8 编码，请转换为 UTF-8 后重试');
    expect(createContent).not.toHaveBeenCalled();
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'entry.txt', bytes: Buffer.from('正文') },
    { name: 'entry.md', bytes: Buffer.alloc(1024 * 1024 + 1) }
  ])('keeps service validation for $name with $bytes.length bytes', async ({ name, bytes }) => {
    await expect(new EditorService(database).importMarkdown(bytes, name, 'article')).rejects.toThrow(
      '仅接受不超过 1 MiB 的 UTF-8 .md'
    );
    expect(createContent).not.toHaveBeenCalled();
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it('returns the new draft id and preserves unparsed metadata in valid Markdown', async () => {
    const body = '---\nunknown: 保留\n---\n# 导入标题\n\n正文';
    await expect(new EditorService(database).importMarkdown(Buffer.from(body), 'entry.MD', 'article')).resolves.toEqual(
      {
        id: contentId,
        warnings: ['导入只建立新草稿；站内媒体引用需要另外核对。', '未解析的元数据已原样保留在正文中。']
      }
    );
    expect(saveDraft).toHaveBeenCalledExactlyOnceWith(
      contentId,
      { body, title: '导入标题', slug: 'draft-01234567' },
      0
    );
  });
});
