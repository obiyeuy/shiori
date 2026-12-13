import {
  fieldsFor,
  documentMimes,
  maxDocumentBytes,
  type DocumentFormat,
  type MetadataValues,
  type MetadataKey
} from '../../document-metadata.js';
import { officeMetadata } from './office.js';
import { pdfMetadata } from './pdf.js';
function inspect(bytes: Buffer, name: string): DocumentFormat {
  if (bytes.length > maxDocumentBytes) throw new Error('文件不能超过 50 MiB');
  if (!bytes.length) throw new Error('请选择非空文件');
  const extension = name.split('.').at(-1)?.toLowerCase();
  if (!extension || !['docx', 'xlsx', 'pptx', 'pdf'].includes(extension))
    throw new Error('仅支持 DOCX、XLSX、PPTX 和 PDF；旧版 DOC、XLS、PPT 请先另存为新格式');
  const pdf = bytes.subarray(0, 5).toString() === '%PDF-';
  const zip = bytes.length > 4 && bytes.readUInt32LE(0) === 0x04034b50;
  if ((extension === 'pdf' && !pdf) || (extension !== 'pdf' && !zip))
    throw new Error('文件内容与扩展名不一致，或文件已加密/损坏');
  return extension as DocumentFormat;
}
function validatePatch(input: unknown, format: DocumentFormat): MetadataValues {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('元数据字段格式无效');
  const allowed = fieldsFor(format);
  const patch: MetadataValues = {};
  for (const [key, value] of Object.entries(input)) {
    const field = allowed.find((f) => f.key === key);
    if (!field || typeof value !== 'string') throw new Error('包含不支持的元数据字段');
    if (value.length > 4000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(value))
      throw new Error(`${field.label}过长或包含无效字符`);
    if (field.kind === 'date' && value) {
      const m = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
      const date = new Date(value);
      if (
        !m ||
        !Number.isFinite(date.getTime()) ||
        Number(m[2]) < 1 ||
        Number(m[2]) > 12 ||
        Number(m[3]) < 1 ||
        Number(m[3]) > new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate()
      )
        throw new Error(`${field.label}日期无效，请填写完整的带时区日期`);
      patch[key as MetadataKey] = date.toISOString();
    } else patch[key as MetadataKey] = value;
  }
  return patch;
}
export async function analyzeDocument(bytes: Buffer, name: string) {
  const expected = inspect(bytes, name);
  const result = expected === 'pdf' ? await pdfMetadata(bytes) : await officeMetadata(bytes);
  if (expected !== result.format) throw new Error('文件内容与扩展名不一致');
  return { format: result.format, name, size: bytes.length, values: result.values, signed: result.signed };
}
export async function writeDocument(bytes: Buffer, name: string, input: unknown) {
  const format = inspect(bytes, name);
  const patch = validatePatch(input, format);
  const result = format === 'pdf' ? await pdfMetadata(bytes, patch) : await officeMetadata(bytes, patch);
  if (format !== result.format) throw new Error('文件内容与扩展名不一致');
  const safe =
    name
      .replaceAll('\\', '/')
      .split('/')
      .at(-1)!
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/\.[^.]*$/, '')
      .slice(0, 150) || 'document';
  return { bytes: result.bytes!, name: safe + '-metadata-edited.' + format, mime: documentMimes[format] };
}
