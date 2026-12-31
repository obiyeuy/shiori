import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { ContentStore } from '../../src/lib/server/content/store.js';
import { ClippingFsStore } from '../../src/lib/server/clippings/fs-store.js';
import { serializeFrontmatter } from '../../src/lib/server/content/frontmatter.js';

export async function fileContentFixture() {
  const base = resolve(process.env.SITE_VERIFY_ROOT ?? '.local/verification');
  await mkdir(base, { recursive: true });
  const root = await mkdtemp(resolve(base, 'file-content-'));
  const store = new ContentStore(root, { debounceMs: 0 });
  const clippings = new ClippingFsStore(root, { debounceMs: 0 });
  async function put(path: string, source: string | Buffer) {
    const target = resolve(root, path);
    const child = relative(root, target);
    if (!child || child === '..' || child.startsWith(`..${sep}`)) throw new Error('Invalid fixture path');
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, source);
  }
  async function document(path: string, attributes: Record<string, unknown>, body = '正文') {
    await put(path, serializeFrontmatter({ date: '2026-01-01', ...attributes }, body));
  }
  return { root, store, clippings, put, document };
}
