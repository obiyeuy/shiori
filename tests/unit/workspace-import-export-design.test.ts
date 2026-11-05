import { readSource } from '../helpers/source';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readSource(resolve(process.cwd(), 'src/routes/workspace/import-export/+page.svelte'), 'utf8');
const server = readSource(resolve(process.cwd(), 'src/routes/workspace/import-export/+page.server.ts'), 'utf8');

describe('workspace import/export desk design', () => {
  it('exposes a guided import flow with client-side file feedback', () => {
    expect(source).toContain('aria-label="导入步骤"');
    expect(source).toContain('class="dropzone"');
    expect(source).toContain('function inspectFile');
    expect(source).toContain('role="alert"');
    expect(source).toContain('disabled={!isImportReady()}');
    expect(source).toContain('<Field label="内容类型" id="content-type">');
  });

  it('shows recent content with direct draft downloads and editor links', () => {
    expect(server).toContain('WHERE NOT c.archived');
    expect(server).toContain('LIMIT 20');
    expect(source).toContain('class="export-list"');
    expect(source).toContain('/workspace/import-export/download?id=');
    expect(source).toContain('/workspace/content/${item.id}/edit');
    expect(source).toContain('class="empty-export"');
  });

  it('keeps touch-sized actions and a narrow layout', () => {
    expect(source).toContain('.form-actions button{min-height:44px}');
    expect(source).toContain('.text-action{display:inline-flex');
    expect(source).toContain('@media(max-width:520px)');
  });
});
