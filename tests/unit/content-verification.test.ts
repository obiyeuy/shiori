import { expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileContentFixture } from '../helpers/file-content.js';
import { verifyContentTree } from '../../src/lib/server/migration/verify.js';
it('keeps the content publishing verifier independent from removed storage code', async () => {
  const fixture = await fileContentFixture();
  await fixture.document('articles/published.md', { title: '公开校验', featured: true });
  await fixture.document('notes/draft.md', { title: '草稿', draft: true }, '![待补图片](assets/pending.png)');
  expect((await verifyContentTree(fixture.root)).ok).toBe(false);
  expect(await verifyContentTree(fixture.root, { allowDraftErrors: true })).toMatchObject({
    ok: true,
    counts: { published: 1, drafts: 1 }
  });
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['--import', 'tsx', 'scripts/verify-export.ts', '--root', fixture.root, '--structure-only', '--allow-draft-errors'],
    { env: { ...process.env, TSX_DISABLE_CACHE: '1' } }
  );
  expect(JSON.parse(stdout)).toMatchObject({ ok: true, errors: [] });
});
it('rejects Markdown outside supported content directories', async () => {
  const fixture = await fileContentFixture();
  await fixture.put('unknown/readme.md', '# 错误目录');
  const result = await verifyContentTree(fixture.root);
  expect(result.ok).toBe(false);
  expect(result.errors.join(' ')).toContain('不符合内容目录结构');
});
