import { mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

export async function buildWorker(output) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const destination = resolve(output);
  // Every caller selects a fresh retained directory. Never clean or overwrite a previous build.
  await mkdir(destination, { recursive: false, mode: 0o700 });
  const program = ts.createProgram(
    [resolve(root, 'scripts/schedule-worker.ts'), resolve(root, 'scripts/document-metadata-worker.ts')],
    {
      target: ts.ScriptTarget.ES2023,
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      rootDir: root,
      outDir: destination,
      strict: true,
      skipLibCheck: true,
      esModuleInterop: true,
      noEmitOnError: true
    }
  );
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length)
    throw new Error(
      ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCurrentDirectory: () => root,
        getCanonicalFileName: (name) => name,
        getNewLine: () => '\n'
      })
    );
  const emitted = program.emit();
  if (emitted.emitSkipped) throw new Error('Worker compilation failed');
  return resolve(destination, 'scripts/schedule-worker.js');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const output = process.argv[2] ?? (process.env.SITE_VERIFY_ROOT && resolve(process.env.SITE_VERIFY_ROOT, 'workers'));
  if (!output) throw new Error('Select a fresh retained worker output directory');
  console.log('Compiled worker:', await buildWorker(output));
}
