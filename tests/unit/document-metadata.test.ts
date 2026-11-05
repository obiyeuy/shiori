import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { analyzeDocument, writeDocument } from '../../src/lib/server/document-metadata/service';
import { officeFixture, pdfFixture, xmpXml, coreXml } from '../helpers/document-metadata';
import { openOffice } from '../../src/lib/server/document-metadata/office';
import { fieldsFor, metadataPatch } from '../../src/lib/document-metadata';

describe('document metadata real bytes', () => {
  it.each(['docx', 'xlsx', 'pptx'] as const)(
    'edits %s attributes and preserves non-property content',
    async (format) => {
      const source = await officeFixture(format);
      const before = await analyzeDocument(source, `测试.${format}`);
      expect(before.format).toBe(format);
      expect(before.values.author).toBe('原作者');
      expect(before.values.createdAt).toBe('2020-01-02T03:04:05Z');
      const output = await writeDocument(source, `测试.${format}`, {
        title: '标题 <&> " 中文',
        author: '新作者',
        lastModifiedBy: '',
        createdAt: '2024-01-02T11:04:05+08:00',
        company: '公司',
        application: ''
      });
      const after = await analyzeDocument(output.bytes, output.name);
      expect(after.values).toMatchObject({
        title: '标题 <&> " 中文',
        author: '新作者',
        lastModifiedBy: '',
        createdAt: '2024-01-02T03:04:05.000Z',
        company: '公司',
        application: ''
      });
      expect(output.name).toBe(`测试-metadata-edited.${format}`);
      const a = await openOffice(source);
      const b = await openOffice(output.bytes);
      try {
        const path = { docx: 'word/document.xml', xlsx: 'xl/workbook.xml', pptx: 'ppt/presentation.xml' }[format];
        expect(await b.read(path)).toEqual(await a.read(path));
        expect((await b.read('docProps/core.xml'))!.toString()).toContain('<p:revision>7</p:revision>');
      } finally {
        a.close();
        b.close();
      }
    }
  );
  it('creates missing property parts and follows nonstandard relationship paths', async () => {
    for (const opts of [{ missing: true }, { customPath: true }]) {
      const source = await officeFixture('docx', opts);
      const out = await writeDocument(source, 'test.docx', { author: '新增作者', manager: '负责人' });
      expect((await analyzeDocument(out.bytes, out.name)).values).toMatchObject({
        author: '新增作者',
        manager: '负责人'
      });
      const zip = await openOffice(out.bytes);
      try {
        expect((await zip.read('_rels/.rels'))!.toString()).toContain('extended-properties');
        if (opts.customPath) expect((await zip.read('properties/identity.xml'))!.toString()).toContain('新增作者');
      } finally {
        zip.close();
      }
    }
  });
  it('rejects invalid XML and entity declarations', async () => {
    await expect(analyzeDocument(await officeFixture('docx', { xml: '<broken' }), 'a.docx')).rejects.toThrow();
    await expect(
      analyzeDocument(await officeFixture('docx', { xml: '<!DOCTYPE a [<!ENTITY b "xx">]>' + coreXml }), 'a.docx')
    ).rejects.toThrow();
  });
  it('refuses signed Office writes', async () => {
    const bytes = await officeFixture('docx', { signed: true });
    expect((await analyzeDocument(bytes, 'a.docx')).signed).toBe(true);
    await expect(writeDocument(bytes, 'a.docx', { author: 'x' })).rejects.toThrow(/签名/);
  });
  it('rejects unknown fields, invalid dates and fake extensions', async () => {
    const bytes = await officeFixture();
    await expect(writeDocument(bytes, 'a.docx', { oops: 'x' })).rejects.toThrow(/字段/);
    await expect(writeDocument(bytes, 'a.docx', { createdAt: '2024-02-31T00:00:00Z' })).rejects.toThrow(/日期/);
    await expect(analyzeDocument(bytes, 'a.pdf')).rejects.toThrow();
    await expect(analyzeDocument(Buffer.from('fake'), 'a.doc')).rejects.toThrow();
    await expect(analyzeDocument(Buffer.alloc(50 * 1024 * 1024 + 1), 'a.docx')).rejects.toThrow(/50/);
  });
  it('roundtrips PDF Info and XMP together, including clear and unicode fields', async () => {
    const source = await pdfFixture({ xmp: xmpXml });
    const before = await analyzeDocument(source, 'a.pdf');
    expect(before.values.title).toBe('XMP 标题');
    expect(before.values.author).toBe('XMP 作者');
    expect(before.values.producer).toBe('Original producer');
    const out = await writeDocument(source, 'a.pdf', {
      title: '新标题<&>',
      author: '',
      producer: '',
      creator: '中文工具',
      createdAt: '',
      modifiedAt: '2024-01-01T08:00:00+08:00'
    });
    const after = await analyzeDocument(out.bytes, out.name);
    expect(after.values).toMatchObject({
      title: '新标题<&>',
      author: '',
      producer: '',
      creator: '中文工具',
      createdAt: '',
      modifiedAt: '2024-01-01T00:00:00.000Z'
    });
    const pdf = await PDFDocument.load(out.bytes, { updateMetadata: false });
    expect(pdf.getTitle()).toBe('新标题<&>');
    expect(pdf.getAuthor()).toBeUndefined();
    expect(pdf.getProducer()).toBeUndefined();
    expect(pdf.getCreationDate()).toBeUndefined();
    expect(pdf.getPageCount()).toBe(1);
    const raw = pdf.catalog.lookup(PDFName.of('Metadata')) as PDFRawStream;
    const xml = Buffer.from(decodePDFRawStream(raw).decode()).toString();
    expect(xml).toContain('untouched');
    expect(xml).not.toContain('Stale title');
    expect(xml).not.toContain('XMP 作者');
    expect(xml).not.toContain('Original producer');
    const original = await PDFDocument.load(source, { updateMetadata: false });
    expect(pdf.getPage(0).node.Contents()!.toString()).toBe(original.getPage(0).node.Contents()!.toString());
  });
  it('does not introduce automatic PDF metadata on write', async () => {
    const source = await pdfFixture();
    const first = await writeDocument(source, 'a.pdf', { producer: '', creator: '', modifiedAt: '' });
    const second = await writeDocument(first.bytes, first.name, { title: 'Only title' });
    const read = await analyzeDocument(second.bytes, second.name);
    expect(read.values).toMatchObject({ producer: '', creator: '', modifiedAt: '' });
  });
  it('refuses signed PDF writes and malformed XMP', async () => {
    const signed = await pdfFixture({ signed: true });
    expect((await analyzeDocument(signed, 'a.pdf')).signed).toBe(true);
    await expect(writeDocument(signed, 'a.pdf', { author: 'x' })).rejects.toThrow(/签名/);
    await expect(analyzeDocument(await pdfFixture({ xmp: '<bad' }), 'a.pdf')).rejects.toThrow();
  });
});

it('rejects inflated XML and excessive declared ZIP expansion', async () => {
  const tooLarge = await officeFixture('docx', { xml: coreXml.replace('原作者', 'x'.repeat(2 * 1024 * 1024)) });
  await expect(analyzeDocument(tooLarge, 'a.docx')).rejects.toThrow(/大小|限制/);
  const fake = Buffer.from(await officeFixture());
  const central = fake.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  fake.writeUInt32LE(201 * 1024 * 1024, central + 24);
  await expect(analyzeDocument(fake, 'a.docx')).rejects.toThrow(/解压|限制/);
});
it('synchronizes PDF keyword bags and duplicate XMP attribute forms', async () => {
  const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><r:RDF xmlns:r="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><r:Description xmlns:d="http://purl.org/dc/elements/1.1/" xmlns:p="http://ns.adobe.com/pdf/1.3/" p:Keywords="old" d:creator="Old hidden author"><d:subject><r:Bag><r:li>old</r:li></r:Bag></d:subject></r:Description></r:RDF></x:xmpmeta>`;
  const out = await writeDocument(await pdfFixture({ xmp }), 'a.pdf', { keywords: '中文, second', author: 'new' });
  const pdf = await PDFDocument.load(out.bytes, { updateMetadata: false });
  const raw = pdf.catalog.lookup(PDFName.of('Metadata')) as PDFRawStream;
  const xml = Buffer.from(decodePDFRawStream(raw).decode()).toString();
  expect(xml).not.toContain('old');
  expect(xml).not.toContain('Old hidden author');
  expect(pdf.getKeywords()).toBe('中文, second');
  expect((await analyzeDocument(out.bytes, 'a.pdf')).values.author).toBe('new');
});
it('clears explicitly blank fields even when empty XMP hides nonempty PDF Info', async () => {
  const source = await pdfFixture({
    xmp: xmpXml.replace('XMP 标题', '').replace('<r:li xml:lang="en">Stale title</r:li>', '').replace('XMP 作者', '')
  });
  const original = (await analyzeDocument(source, 'a.pdf')).values;
  expect(original.title).toBe('');
  expect(original.author).toBe('');
  const keys = fieldsFor('pdf').map((field) => field.key);
  const values = Object.fromEntries(keys.map((key) => [key, '']));
  const patch = metadataPatch('pdf', values, original, keys);
  const out = await writeDocument(source, 'a.pdf', patch);
  const pdf = await PDFDocument.load(out.bytes, { updateMetadata: false });
  expect(pdf.getTitle()).toBeUndefined();
  expect(pdf.getAuthor()).toBeUndefined();
});
it.each(['utf-16le', 'utf-16be'] as const)(
  'reads %s XML and writes a consistent UTF-8 declaration',
  async (encoding) => {
    const body = Buffer.from(coreXml.replace('version="1.0"', 'version="1.0" encoding="UTF-16"'), 'utf16le');
    if (encoding === 'utf-16be') body.swap16();
    const xml = Buffer.concat([Buffer.from(encoding === 'utf-16le' ? [0xff, 0xfe] : [0xfe, 0xff]), body]);
    const source = await officeFixture('docx', { xml });
    expect((await analyzeDocument(source, 'a.docx')).values.author).toBe('原作者');
    const out = await writeDocument(source, 'a.docx', { author: '新作者' });
    expect((await analyzeDocument(out.bytes, 'a.docx')).values.author).toBe('新作者');
    const zip = await openOffice(out.bytes);
    try {
      expect((await zip.read('docProps/core.xml'))!.toString()).toContain('encoding="UTF-8"');
    } finally {
      zip.close();
    }
  }
);
it('preserves strict OOXML extended-property namespaces on edit', async () => {
  const uri = 'http://purl.oclc.org/ooxml/officeDocument/extendedProperties';
  const source = await officeFixture('docx', {
    extras: {
      'docProps/app.xml': `<Properties xmlns="${uri}"><Company>原公司</Company><Application>Original app</Application></Properties>`
    }
  });
  expect((await analyzeDocument(source, 'a.docx')).values.company).toBe('原公司');
  const out = await writeDocument(source, 'a.docx', { company: '新公司' });
  expect((await analyzeDocument(out.bytes, 'a.docx')).values).toMatchObject({
    company: '新公司',
    application: 'Original app'
  });
  const zip = await openOffice(out.bytes);
  try {
    expect((await zip.read('docProps/app.xml'))!.toString()).toContain(uri);
  } finally {
    zip.close();
  }
});
it('creates strict extended properties for a strict document with no app part', async () => {
  const source = await officeFixture('docx', {
    extras: {
      '_rels/.rels':
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
    }
  });
  const out = await writeDocument(source, 'a.docx', { company: '新增公司' });
  const zip = await openOffice(out.bytes);
  try {
    expect((await zip.read('docProps/app.xml'))!.toString()).toContain(
      'http://purl.oclc.org/ooxml/officeDocument/extendedProperties'
    );
    expect((await zip.read('_rels/.rels'))!.toString()).toContain(
      'http://purl.oclc.org/ooxml/officeDocument/relationships/extendedProperties'
    );
  } finally {
    zip.close();
  }
  expect((await analyzeDocument(out.bytes, 'a.docx')).values.company).toBe('新增公司');
});
it('rejects excessive PDF structural-stream expansion before builtin decoding', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const content = Buffer.alloc(17 * 1024 * 1024, 32);
  content.write('9999 0 null');
  pdf.context.register(pdf.context.flateStream(content, { Type: 'ObjStm', N: 1, First: 7 }));
  const source = Buffer.from(await pdf.save({ useObjectStreams: false }));
  expect(source.length).toBeLessThan(100000);
  await expect(analyzeDocument(source, 'a.pdf')).rejects.toThrow(/解压|限制|复杂/);
});
