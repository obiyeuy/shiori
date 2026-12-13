import {
  PDFDocument,
  PDFName,
  PDFDict,
  PDFArray,
  PDFRawStream,
  PDFHexString,
  PDFString,
  type PDFObject
} from 'pdf-lib';
import { inflateSync } from 'node:zlib';
import { parseXml, serializeXml, elements, ns, xmlLimit } from './xml.js';
import type { Document, Element } from '@xmldom/xmldom';
import type { MetadataKey, MetadataValues } from '../../document-metadata.js';
import { loadBoundedPdf, PdfLimitError } from './pdf-loader.js';
const infoNames: Partial<Record<MetadataKey, string>> = {
  title: 'Title',
  author: 'Author',
  subject: 'Subject',
  keywords: 'Keywords',
  creator: 'Creator',
  producer: 'Producer',
  createdAt: 'CreationDate',
  modifiedAt: 'ModDate'
};
const xmpProperties: Partial<Record<MetadataKey, [string, string, 'alt' | 'seq' | 'text' | 'bag']>> = {
  title: [ns.dc, 'dc:title', 'alt'],
  author: [ns.dc, 'dc:creator', 'seq'],
  subject: [ns.dc, 'dc:description', 'alt'],
  keywords: [ns.pdf, 'pdf:Keywords', 'text'],
  creator: [ns.xmp, 'xmp:CreatorTool', 'text'],
  producer: [ns.pdf, 'pdf:Producer', 'text'],
  createdAt: [ns.xmp, 'xmp:CreateDate', 'text'],
  modifiedAt: [ns.xmp, 'xmp:ModifyDate', 'text']
};
function xmpText(doc: Document, uri: string, name: string): string | undefined {
  const local = name.split(':').at(-1)!;
  const nodes = elements(doc, uri, local);
  if (nodes.length) {
    const node = nodes[0];
    const items = elements(node, ns.rdf, 'li');
    if (items.length)
      return (
        items.find((e) => e.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'lang') === 'x-default')
          ?.textContent ??
        items.map((e) => e.textContent).join(', ') ??
        ''
      );
    return node.textContent ?? '';
  }
  for (const desc of elements(doc, ns.rdf, 'Description'))
    if (desc.hasAttributeNS(uri, local)) return desc.getAttributeNS(uri, local) ?? '';
  return undefined;
}
function removeXmp(doc: Document, uri: string, name: string) {
  const local = name.split(':').at(-1)!;
  for (const node of elements(doc, uri, local)) node.parentNode?.removeChild(node);
  for (const desc of elements(doc, ns.rdf, 'Description')) desc.removeAttributeNS(uri, local);
}
function writeXmp(doc: Document, desc: Element, uri: string, name: string, kind: string, value: string) {
  removeXmp(doc, uri, name);
  if (!value) return;
  const property = doc.createElementNS(uri, name);
  property.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:' + name.split(':')[0], uri);
  if (kind === 'text') property.textContent = value;
  else {
    const list = doc.createElementNS(ns.rdf, kind === 'alt' ? 'rdf:Alt' : kind === 'seq' ? 'rdf:Seq' : 'rdf:Bag');
    list.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:rdf', ns.rdf);
    for (const item of kind === 'bag'
      ? value
          .split(/[,，;；]/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [value]) {
      const li = doc.createElementNS(ns.rdf, 'rdf:li');
      if (kind === 'alt') li.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:lang', 'x-default');
      li.textContent = item;
      list.appendChild(li);
    }
    property.appendChild(list);
  }
  desc.appendChild(property);
}
function hasSignature(pdf: PDFDocument) {
  const seen = new Set<PDFObject>();
  function visit(obj: PDFObject, depth = 0): boolean {
    if (seen.has(obj)) return false;
    seen.add(obj);
    if (depth > 100 || seen.size > 100000) throw new Error('PDF 结构过于复杂，暂不支持处理');
    if (obj instanceof PDFDict) {
      if (obj.has(PDFName.of('ByteRange')) || obj.get(PDFName.of('Type')) === PDFName.of('Sig')) return true;
      for (const [, value] of obj.entries()) if (visit(value, depth + 1)) return true;
    }
    if (obj instanceof PDFArray) for (const value of obj.asArray()) if (visit(value, depth + 1)) return true;
    return false;
  }
  return pdf.context.enumerateIndirectObjects().some(([, obj]) => visit(obj));
}
function readXmp(pdf: PDFDocument): Document | undefined {
  const object = pdf.catalog.lookup(PDFName.of('Metadata'));
  if (!object) return undefined;
  if (!(object instanceof PDFRawStream)) throw new Error('PDF XMP 结构不受支持');
  let data = Buffer.from(object.getContents());
  if (data.length > xmlLimit) throw new Error('PDF XMP 大小超过限制');
  const filter = object.dict.lookup(PDFName.of('Filter'));
  const filters = filter instanceof PDFArray ? filter.asArray() : filter ? [filter] : [];
  if (filters.length) {
    if (filters.length !== 1 || filters[0] !== PDFName.of('FlateDecode') || object.dict.has(PDFName.of('DecodeParms')))
      throw new Error('PDF XMP 压缩方式暂不支持');
    try {
      data = inflateSync(data, { maxOutputLength: xmlLimit });
    } catch {
      throw new Error('PDF XMP 解压失败或大小超过限制');
    }
  }
  const doc = parseXml(data);
  if (elements(doc, ns.rdf, 'RDF').length !== 1 || !elements(doc, ns.rdf, 'Description').length)
    throw new Error('PDF XMP 结构无效');
  return doc;
}
export async function pdfMetadata(bytes: Buffer, patch?: MetadataValues) {
  let pdf: PDFDocument;
  try {
    pdf = await loadBoundedPdf(bytes);
  } catch (error) {
    if (error instanceof PdfLimitError) throw error;
    throw new Error('PDF 已加密、损坏或格式不受支持', { cause: error });
  }
  const signed = hasSignature(pdf);
  if (patch && signed) throw new Error('文件带有数字签名，修改元数据会使签名失效，暂不支持写回');
  const xmp = readXmp(pdf);
  const values: MetadataValues = {};
  const info = pdf.context.lookup(pdf.context.trailerInfo.Info);
  if (info && !(info instanceof PDFDict)) throw new Error('PDF 文档属性结构无效');
  for (const [key, name] of Object.entries(infoNames) as [MetadataKey, string][]) {
    const raw = info?.lookup(PDFName.of(name));
    let value = raw instanceof PDFString || raw instanceof PDFHexString ? raw.decodeText() : '';
    if (value && (key === 'createdAt' || key === 'modifiedAt')) {
      try {
        value = (key === 'createdAt' ? pdf.getCreationDate() : pdf.getModificationDate())?.toISOString() ?? value;
      } catch {
        /* Preserve invalid original date until explicitly edited. */
      }
    }
    const prop = xmpProperties[key];
    if (xmp && prop) {
      const alternate = xmpText(xmp, prop[0], prop[1]);
      if (alternate !== undefined) value = alternate;
      else if (key === 'keywords') value = xmpText(xmp, ns.dc, 'dc:subject') ?? value;
    }
    values[key] = value;
  }
  if (!patch) return { format: 'pdf' as const, values, signed };
  const dict = info ?? pdf.context.obj({});
  if (!info) pdf.context.trailerInfo.Info = pdf.context.register(dict);
  const doc =
    xmp ??
    parseXml(
      `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="${ns.rdf}"><rdf:Description rdf:about=""/></rdf:RDF></x:xmpmeta>`
    );
  const desc = elements(doc, ns.rdf, 'Description')[0];
  for (const [key, value] of Object.entries(patch) as [MetadataKey, string][]) {
    const name = infoNames[key]!;
    if (value === '') dict.delete(PDFName.of(name));
    else if (key === 'createdAt' || key === 'modifiedAt')
      dict.set(
        PDFName.of(name),
        PDFString.of('D:' + new Date(value).toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z')
      );
    else dict.set(PDFName.of(name), PDFHexString.fromText(value));
    const [uri, qname, kind] = xmpProperties[key]!;
    writeXmp(doc, desc, uri, qname, kind, value);
    if (key === 'keywords') writeXmp(doc, desc, ns.dc, 'dc:subject', 'bag', value);
    if (key === 'modifiedAt') writeXmp(doc, desc, ns.xmp, 'xmp:MetadataDate', 'text', value);
  }
  if (Object.keys(patch).length) {
    const stream = pdf.context.flateStream(serializeXml(doc), { Type: 'Metadata', Subtype: 'XML' });
    const ref = pdf.catalog.get(PDFName.of('Metadata'));
    if (ref && 'objectNumber' in ref) pdf.context.assign(ref as import('pdf-lib').PDFRef, stream);
    else pdf.catalog.set(PDFName.of('Metadata'), pdf.context.register(stream));
  }
  return { format: 'pdf' as const, values, signed, bytes: Buffer.from(await pdf.save({ useObjectStreams: false })) };
}
