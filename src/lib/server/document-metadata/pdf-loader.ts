import { PDFParser, PDFDocument, PDFRawStream, PDFName, PDFNumber, PDFArray, type PDFContext } from 'pdf-lib';
import { inflateSync } from 'node:zlib';

const streamLimit = 16 * 1024 * 1024,
  totalLimit = 64 * 1024 * 1024,
  objectLimit = 100000;
export class PdfLimitError extends Error {}
function limited(message: string): never {
  throw new PdfLimitError(message);
}
function integer(value: unknown, max = objectLimit) {
  const number = value instanceof PDFNumber ? value.asNumber() : NaN;
  if (!Number.isSafeInteger(number) || number < 0 || number > max) limited('PDF 结构数量或范围超过限制');
  return number;
}
class BoundedParser extends PDFParser {
  private expanded = 0;
  private depth = 0;
  private count = 0;
  failure?: PdfLimitError;
  override parseObject() {
    this.depth++;
    this.count++;
    try {
      if (this.depth > 100 || this.count > objectLimit) limited('PDF 结构过于复杂，超过处理限制');
      const object = super.parseObject();
      if (!(object instanceof PDFRawStream)) return object;
      const type = object.dict.lookup(PDFName.of('Type'));
      if (type !== PDFName.of('ObjStm') && type !== PDFName.of('XRef')) return object;
      const dict = object.dict.clone();
      const filter = dict.lookup(PDFName.of('Filter'));
      const filters = filter instanceof PDFArray ? filter.asArray() : filter ? [filter] : [];
      if (
        filters.length &&
        (filters.length !== 1 || filters[0] !== PDFName.of('FlateDecode') || dict.has(PDFName.of('DecodeParms')))
      )
        limited('PDF 结构流压缩方式暂不支持');
      let data = object.getContents();
      if (filters.length) {
        try {
          data = inflateSync(data, { maxOutputLength: streamLimit });
        } catch {
          limited('PDF 结构流解压失败或超过 16 MiB 限制');
        }
      }
      this.expanded += data.length;
      if (data.length > streamLimit || this.expanded > totalLimit) limited('PDF 结构流解压总量超过限制');
      if (type === PDFName.of('ObjStm')) {
        integer(dict.lookup(PDFName.of('N')));
        integer(dict.lookup(PDFName.of('First')), data.length);
      } else {
        integer(dict.lookup(PDFName.of('Size')));
        const widths = dict.lookup(PDFName.of('W'));
        if (!(widths instanceof PDFArray) || widths.size() !== 3) limited('PDF 交叉引用结构无效');
        let width = 0;
        for (const value of widths.asArray()) width += integer(value, 8);
        if (!width) limited('PDF 交叉引用宽度无效');
        const index = dict.lookup(PDFName.of('Index'));
        let entries = 0;
        if (index) {
          if (!(index instanceof PDFArray) || index.size() % 2 || index.size() > objectLimit)
            limited('PDF 交叉引用范围无效');
          for (let i = 0; i < index.size(); i += 2) {
            integer(index.lookup(i));
            entries += integer(index.lookup(i + 1));
          }
        } else entries = integer(dict.lookup(PDFName.of('Size')));
        if (entries > objectLimit || entries * width > data.length) limited('PDF 交叉引用条目超过限制或数据不完整');
      }
      // Give pdf-lib an already bounded raw stream, before its unbounded decoder runs.
      dict.delete(PDFName.of('Filter'));
      dict.delete(PDFName.of('DecodeParms'));
      return PDFRawStream.of(dict, data);
    } catch (error) {
      if (error instanceof PdfLimitError) this.failure = error;
      throw error;
    } finally {
      this.depth--;
    }
  }
}
export async function loadBoundedPdf(bytes: Buffer) {
  const parser = new BoundedParser(bytes, 100, true);
  let context: PDFContext;
  try {
    context = await parser.parseDocument();
  } catch (error) {
    throw parser.failure ?? error;
  }
  // pdf-lib 1.17.1 has a private TS constructor accepting a parsed context.
  // Keep this adapter pinned and covered by compressed-object roundtrip tests.
  const Document = PDFDocument as unknown as {
    new (context: PDFContext, ignoreEncryption: boolean, updateMetadata: boolean): PDFDocument;
  };
  return new Document(context, false, false);
}
