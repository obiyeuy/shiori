import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { dirname, resolve, sep, extname } from 'node:path';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const require = createRequire(import.meta.url);
const root = dirname(require.resolve('vditor'));
const types: Record<string, string> = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif'
};
export const GET: RequestHandler = async ({ params }) => {
  const path = params.path ?? '';
  if (
    !/^dist\/(js|css|images)\//.test(path) ||
    path.split('/').some((part) => part === '..' || part === '.') ||
    path.includes('\\')
  )
    error(404);
  const file = resolve(root, path.slice(5));
  const type = types[extname(file)];
  if (!file.startsWith(root + sep) || !type) error(404);
  try {
    return new Response(await readFile(file), {
      headers: { 'content-type': type, 'x-content-type-options': 'nosniff' }
    });
  } catch {
    error(404);
  }
};
