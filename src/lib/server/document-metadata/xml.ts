import { DOMParser, XMLSerializer, type Document, type Element } from '@xmldom/xmldom';
export const xmlLimit = 2 * 1024 * 1024;
export const ns = {
  core: 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties',
  dc: 'http://purl.org/dc/elements/1.1/',
  terms: 'http://purl.org/dc/terms/',
  app: 'http://schemas.openxmlformats.org/officeDocument/2006/extended-properties',
  rels: 'http://schemas.openxmlformats.org/package/2006/relationships',
  types: 'http://schemas.openxmlformats.org/package/2006/content-types',
  rdf: 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
  pdf: 'http://ns.adobe.com/pdf/1.3/',
  xmp: 'http://ns.adobe.com/xap/1.0/'
};
export function parseXml(bytes: Buffer | string): Document {
  if (Buffer.byteLength(bytes) > xmlLimit) throw new Error('元数据 XML 超过 2 MiB 限制');
  let text: string;
  try {
    const encoding =
      typeof bytes === 'string'
        ? 'utf-8'
        : (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0x3c && bytes[1] === 0)
          ? 'utf-16le'
          : (bytes[0] === 0xfe && bytes[1] === 0xff) || (bytes[0] === 0 && bytes[1] === 0x3c)
            ? 'utf-16be'
            : 'utf-8';
    text = typeof bytes === 'string' ? bytes : new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw new Error('元数据 XML 编码无效或暂不支持');
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('不支持包含 DTD 或实体声明的元数据');
  try {
    return new DOMParser({
      onError: () => {
        throw new Error('invalid XML');
      }
    }).parseFromString(text, 'application/xml');
  } catch {
    throw new Error('文档元数据 XML 损坏，无法安全处理');
  }
}
export function serializeXml(doc: Document) {
  return Buffer.from(
    new XMLSerializer()
      .serializeToString(doc)
      .replace(/^<\?xml\s[^?]*\?>/, (declaration) =>
        declaration.replace(/\bencoding\s*=\s*(['"])[^'"]*\1/i, 'encoding="UTF-8"')
      )
  );
}
export function elements(doc: Document | Element, uri: string, name: string) {
  return Array.from(doc.getElementsByTagNameNS(uri, name));
}
export function newXml(uri: string, name: string) {
  return parseXml(`<${name} xmlns:${name.split(':')[0]}="${uri}"/>`);
}
export function setProperty(doc: Document, uri: string, name: string, value: string) {
  const root = doc.documentElement!;
  for (const element of elements(doc, uri, name.split(':').at(-1)!)) element.parentNode?.removeChild(element);
  if (value === '') return;
  const element = doc.createElementNS(uri, name);
  element.textContent = value;
  root.appendChild(element);
}
