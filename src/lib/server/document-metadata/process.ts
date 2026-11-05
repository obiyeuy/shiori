import { Worker } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { MetadataDocument } from '../../document-metadata.js';
export type ProcessResult = MetadataDocument | { bytes: Uint8Array; name: string; mime: string };
export function processDocument(
  mode: 'analyze' | 'write',
  bytes: Buffer,
  name: string,
  patch: unknown
): Promise<ProcessResult> {
  const compiled = resolve('workers/scripts/document-metadata-worker.js');
  const data = { mode, bytes: new Uint8Array(bytes), name, patch };
  // Production uses precompiled JS; the TypeScript loader is used only in local development/tests.
  const options = { stdout: true, stderr: true, resourceLimits: { maxOldGenerationSizeMb: 256 } };
  const worker = existsSync(compiled)
    ? new Worker(compiled, { ...options, workerData: data })
    : new Worker("require('tsx/cjs'); require(require('node:worker_threads').workerData.entry)", {
        ...options,
        eval: true,
        workerData: { ...data, entry: resolve('scripts/document-metadata-worker.ts') }
      });
  // Parser diagnostics may contain source fragments. Drain them without logging document data.
  worker.stdout?.resume();
  worker.stderr?.resume();
  return new Promise((resolveResult, reject) => {
    const timer = setTimeout(() => {
      void worker.terminate();
      reject(new Error('文档处理超时，请尝试较小的文件'));
    }, 20000);
    worker.once('message', (message) => {
      clearTimeout(timer);
      void worker.terminate();
      if (message.ok) resolveResult(message.value);
      else reject(new Error(message.error));
    });
    worker.once('error', () => {
      clearTimeout(timer);
      reject(new Error('文档过大或过于复杂，暂时无法处理'));
    });
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('文档处理已中止，请检查文件后重试'));
    });
  });
}
