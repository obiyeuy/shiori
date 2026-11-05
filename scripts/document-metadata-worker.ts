import { parentPort, workerData } from 'node:worker_threads';
import { analyzeDocument, writeDocument } from '../src/lib/server/document-metadata/service.js';
const { mode, bytes, name, patch } = workerData;
const operation =
  mode === 'analyze' ? analyzeDocument(Buffer.from(bytes), name) : writeDocument(Buffer.from(bytes), name, patch);
void operation.then(
  (value) => parentPort!.postMessage({ ok: true, value }),
  (error) =>
    parentPort!.postMessage({
      ok: false,
      error:
        error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
          ? error.message
          : '文件无法解析，请确认文件完整且未加密'
    })
);
