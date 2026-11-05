import { afterAll, describe, expect, it } from 'vitest';
import { testDatabase } from '../helpers/database.js';
import { ContentRepository } from '../../src/lib/server/content/repository.js';
import { WorkspaceService } from '../../src/lib/server/workspace/service.js';

const db = await testDatabase();
afterAll(() => db.end());
const repo = new ContentRepository(db);
const workspace = new WorkspaceService(db);

describe('content library presentation', () => {
  it('keeps an untitled long Markdown draft out of the title and bounds its excerpt', async () => {
    const id = await repo.createContent('article');
    const body = '第一次打开 ComfyUI，先学习基础工作流。\n\n## 章节\n正文'.repeat(300);
    await repo.saveDraft(id, { body }, 0);
    const row = (await workspace.contents({ q: 'ComfyUI' })).items.find((item) => item.id === id)!;
    expect(row.title).toBe('未命名内容');
    expect(row).toHaveProperty('excerpt');
    expect(row.excerpt).toBe(body.slice(0, 160));
  });

  it('treats a whitespace title as missing and prefers the authored summary', async () => {
    const id = await repo.createContent('note');
    await repo.saveDraft(id, { title: '   ', summary: '用于识别这篇笔记的摘要', body: '正文内容' }, 0);
    const row = (await workspace.contents({ q: '正文内容' })).items.find((item) => item.id === id)!;
    expect(row.title).toBe('未命名内容');
    expect(row).toMatchObject({ excerpt: '用于识别这篇笔记的摘要' });
  });

  it('preserves real titles, bounded moment snippets and empty drafts', async () => {
    const article = await repo.createContent('article');
    await repo.saveDraft(article, { title: '工作流入门', summary: '介绍', body: '完整正文' }, 0);
    const moment = await repo.createContent('moment');
    const body = '今天的写作记录。'.repeat(100);
    await repo.saveDraft(moment, { body }, 0);
    const empty = await repo.createContent('article');
    const rows = (await workspace.contents()).items;
    expect(rows.find((item) => item.id === article)).toMatchObject({ title: '工作流入门', excerpt: '介绍' });
    expect(rows.find((item) => item.id === moment)).toMatchObject({
      title: body.slice(0, 60),
      excerpt: body.slice(0, 160)
    });
    expect(rows.find((item) => item.id === empty)).toMatchObject({ title: '未命名内容', excerpt: '' });
  });
});
