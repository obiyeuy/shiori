import { verifyContentTree, verifyExport } from '../src/lib/server/migration/verify.js';
const args = process.argv.slice(2);
const option = (name: string) => {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
};
const root = option('--root') ?? option('--out');
if (!root)
  throw new Error(
    '用法：tsx scripts/verify-export.ts --root <内容目录> [--unreferenced-out <孤立媒体目录>] [--structure-only]'
  );
const result = args.includes('--structure-only')
  ? await verifyContentTree(root, { allowDraftErrors: args.includes('--allow-draft-errors') })
  : await verifyExport(root, option('--unreferenced-out'));
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
