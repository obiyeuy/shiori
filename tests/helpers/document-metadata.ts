import { ZipFile } from 'yazl';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';

export async function zipFixture(files: Record<string, string | Buffer>): Promise<Buffer> {
  const zip = new ZipFile();
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    zip.outputStream.on('data', (chunk) => chunks.push(chunk));
    zip.outputStream.on('end', () => resolve(Buffer.concat(chunks)));
    zip.outputStream.on('error', reject);
  });
  for (const [name, body] of Object.entries(files)) zip.addBuffer(Buffer.from(body), name);
  zip.end();
  return result;
}
export const coreXml = `<?xml version="1.0"?><p:coreProperties xmlns:p="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:d="http://purl.org/dc/elements/1.1/" xmlns:t="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><d:title>原始标题</d:title><d:creator>原作者</d:creator><p:lastModifiedBy>旧修改者</p:lastModifiedBy><t:created xsi:type="t:W3CDTF">2020-01-02T03:04:05Z</t:created><p:revision>7</p:revision></p:coreProperties>`;
export async function officeFixture(
  format: 'docx' | 'xlsx' | 'pptx' = 'docx',
  options: {
    missing?: boolean;
    customPath?: boolean;
    signed?: boolean;
    xml?: string | Buffer;
    extras?: Record<string, string | Buffer>;
  } = {}
) {
  const main = {
    docx: ['word/document.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'],
    xlsx: ['xl/workbook.xml', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'],
    pptx: ['ppt/presentation.xml', 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml']
  }[format];
  const path = options.customPath ? 'properties/identity.xml' : 'docProps/core.xml';
  return zipFixture({
    '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/${main[0]}" ContentType="${main[1]}"/>${options.missing ? '' : `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`}</Types>`,
    '_rels/.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="${main[0]}"/>${options.missing ? '' : `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="${path}"/>`}</Relationships>`,
    [main[0]]: `<document>Keep original ${format} content &amp; 中文</document>`,
    ...(options.missing ? {} : { [path]: options.xml ?? coreXml }),
    ...(options.signed ? { '_xmlsignatures/sig1.xml': '<Signature/>' } : {}),
    ...options.extras
  });
}
export async function pdfFixture(options: { xmp?: string; signed?: boolean } = {}) {
  const doc = await PDFDocument.create();
  doc.addPage([320, 200]).drawText('Original page content');
  doc.setTitle('Info title');
  doc.setAuthor('Info author');
  doc.setCreationDate(new Date('2020-01-02T03:04:05Z'));
  if (options.xmp) {
    const stream = doc.context.flateStream(Buffer.from(options.xmp), { Type: 'Metadata', Subtype: 'XML' });
    doc.catalog.set(PDFName.of('Metadata'), doc.context.register(stream));
  }
  if (options.signed)
    doc.context.register(
      doc.context.obj({ Type: 'Sig', ByteRange: [0, 1, 2, 3], Contents: PDFString.of('signature') })
    );
  return Buffer.from(await doc.save());
}
export const xmpXml = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><r:RDF xmlns:r="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><r:Description r:about="" xmlns:d="http://purl.org/dc/elements/1.1/" xmlns:p="http://ns.adobe.com/pdf/1.3/" xmlns:k="urn:keep" p:Producer="Original producer"><d:title><r:Alt><r:li xml:lang="x-default">XMP 标题</r:li><r:li xml:lang="en">Stale title</r:li></r:Alt></d:title><d:creator><r:Seq><r:li>XMP 作者</r:li></r:Seq></d:creator><k:retain>untouched</k:retain></r:Description></r:RDF></x:xmpmeta>`;
