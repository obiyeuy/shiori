import { fromBuffer, type Entry, type ZipFile as ReadZip } from 'yauzl';
import { ZipFile } from 'yazl';
import { posix } from 'node:path';
import type { Readable } from 'node:stream';
import { parseXml, serializeXml, ns, elements, setProperty, newXml, xmlLimit } from './xml.js';
import type { DocumentFormat, MetadataKey, MetadataValues } from '../../document-metadata.js';
const expandedLimit = 200 * 1024 * 1024;
export async function openOffice(bytes: Buffer) {
  const zip = await new Promise<ReadZip>((resolve, reject) =>
    fromBuffer(bytes, { lazyEntries: true, validateEntrySizes: true, strictFileNames: true }, (error, file) =>
      error ? reject(error) : resolve(file!)
    )
  );
  const entries = new Map<string, Entry>();
  let total = 0;
  try {
    await new Promise<void>((resolve, reject) => {
      zip.on('error', reject);
      zip.on('end', resolve);
      zip.on('entry', (entry: Entry) => {
        total += entry.uncompressedSize;
        if (
          entries.size >= 10000 ||
          total > expandedLimit ||
          entries.has(entry.fileName) ||
          entry.generalPurposeBitFlag & 1
        ) {
          reject(new Error('ZIP 条目过多、解压大小超限、重复条目或文件已加密'));
          return;
        }
        entries.set(entry.fileName, entry);
        zip.readEntry();
      });
      zip.readEntry();
    });
  } catch (error) {
    zip.close();
    throw error;
  }
  return {
    entries,
    close: () => zip.close(),
    async read(name: string, limit = xmlLimit): Promise<Buffer | undefined> {
      const entry = entries.get(name);
      if (!entry) return undefined;
      if (entry.uncompressedSize > limit) throw new Error('文档属性大小超过限制');
      const stream = await new Promise<import('node:stream').Readable>((resolve, reject) =>
        zip.openReadStream(entry, (error, read) => (error ? reject(error) : resolve(read!)))
      );
      const chunks: Buffer[] = [];
      let count = 0;
      for await (const chunk of stream) {
        count += chunk.length;
        if (count > limit) {
          stream.destroy();
          throw new Error('文档实际解压大小超过限制');
        }
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    }
  };
}
const coreRelation = 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties';
const appRelation = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties';
const strictAppRelation = 'http://purl.oclc.org/ooxml/officeDocument/relationships/extendedProperties';
const strictAppNamespace = 'http://purl.oclc.org/ooxml/officeDocument/extendedProperties';
const officeRelation = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';
const coreType = 'application/vnd.openxmlformats-package.core-properties+xml';
const appType = 'application/vnd.openxmlformats-officedocument.extended-properties+xml';
const mainTypes: Record<string, Exclude<DocumentFormat, 'pdf'>> = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml': 'pptx'
};
const coreFields: Partial<Record<MetadataKey, [string, string]>> = {
  title: [ns.dc, 'dc:title'],
  author: [ns.dc, 'dc:creator'],
  subject: [ns.dc, 'dc:subject'],
  keywords: [ns.core, 'cp:keywords'],
  description: [ns.dc, 'dc:description'],
  lastModifiedBy: [ns.core, 'cp:lastModifiedBy'],
  category: [ns.core, 'cp:category'],
  createdAt: [ns.terms, 'dcterms:created'],
  modifiedAt: [ns.terms, 'dcterms:modified']
};
const appFields: Partial<Record<MetadataKey, [string, string]>> = {
  company: [ns.app, 'ep:Company'],
  manager: [ns.app, 'ep:Manager'],
  application: [ns.app, 'ep:Application']
};
function partPath(target: string) {
  const path = posix.normalize(target.replace(/^\//, ''));
  if (path.startsWith('../') || path.includes('\\') || /[?#:]/.test(path)) throw new Error('不支持的文档属性路径');
  return path;
}
export async function officeMetadata(bytes: Buffer, patch?: MetadataValues) {
  const zip = await openOffice(bytes);
  try {
    const typeBytes = await zip.read('[Content_Types].xml');
    const relBytes = await zip.read('_rels/.rels');
    if (!typeBytes || !relBytes) throw new Error('不是受支持的 Office 文档');
    const types = parseXml(typeBytes),
      rels = parseXml(relBytes);
    const relationships = elements(rels, ns.rels, 'Relationship');
    if (types.documentElement?.namespaceURI !== ns.types || rels.documentElement?.namespaceURI !== ns.rels)
      throw new Error('Office 文档结构无效');
    const main = relationships.find(
      (e) =>
        e.getAttribute('Type') === officeRelation ||
        e.getAttribute('Type') === 'http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument'
    );
    const strict =
      main?.getAttribute('Type') === 'http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument';
    const mainPath =
      main && main.getAttribute('TargetMode') !== 'External' ? partPath(main.getAttribute('Target') ?? '') : '';
    const declared = elements(types, ns.types, 'Override').find((e) => e.getAttribute('PartName') === '/' + mainPath);
    const format = declared ? mainTypes[declared.getAttribute('ContentType') ?? ''] : undefined;
    if (!format || !zip.entries.has(mainPath)) throw new Error('不支持该 Office 类型或扩展名');
    const signed =
      [...zip.entries.keys()].some((name) => name.toLowerCase().startsWith('_xmlsignatures/')) ||
      relationships.some((e) => (e.getAttribute('Type') ?? '').includes('digital-signature'));
    if (patch && signed) throw new Error('文件带有数字签名，修改元数据会使签名失效，暂不支持写回');
    const changed = new Map<string, Buffer>();
    const values: MetadataValues = {};
    for (const group of [
      {
        relation: coreRelation,
        defaultPath: 'docProps/core.xml',
        type: coreType,
        uri: ns.core,
        root: 'cp:coreProperties',
        fields: coreFields
      },
      {
        relation: appRelation,
        defaultPath: 'docProps/app.xml',
        type: appType,
        uri: ns.app,
        root: 'ep:Properties',
        fields: appFields
      }
    ]) {
      const relation = relationships.find(
        (e) =>
          e.getAttribute('Type') === group.relation ||
          (group.relation === appRelation && e.getAttribute('Type') === strictAppRelation)
      );
      if (relation?.getAttribute('TargetMode') === 'External') throw new Error('不支持外部元数据关系');
      const path = relation ? partPath(relation.getAttribute('Target') ?? '') : group.defaultPath;
      const raw = await zip.read(path);
      const doc = raw
        ? parseXml(raw)
        : newXml(strict && group.uri === ns.app ? strictAppNamespace : group.uri, group.root);
      const propertyNamespace = doc.documentElement?.namespaceURI;
      if (propertyNamespace !== group.uri && !(group.uri === ns.app && propertyNamespace === strictAppNamespace))
        throw new Error('Office 属性命名空间无效');
      let edited = false;
      for (const [key, [fieldUri, qname]] of Object.entries(group.fields) as [MetadataKey, [string, string]][]) {
        const uri = fieldUri === ns.app ? propertyNamespace! : fieldUri;
        values[key] = elements(doc, uri, qname.split(':').at(-1)!)[0]?.textContent ?? '';
        if (patch && Object.hasOwn(patch, key)) {
          setProperty(doc, uri, qname, patch[key]!);
          edited = true;
          if ((key === 'createdAt' || key === 'modifiedAt') && patch[key]) {
            const element = elements(doc, uri, qname.split(':').at(-1)!)[0];
            element.setAttributeNS('http://www.w3.org/2000/xmlns/', 'xmlns:dcterms', ns.terms);
            element.setAttributeNS('http://www.w3.org/2001/XMLSchema-instance', 'xsi:type', 'dcterms:W3CDTF');
          }
        }
      }
      if (edited) {
        changed.set(path, serializeXml(doc));
        if (!relation) {
          const r = rels.createElementNS(ns.rels, 'Relationship');
          r.setAttribute('Id', 'metadata-' + changed.size);
          while (relationships.some((e) => e.getAttribute('Id') === r.getAttribute('Id')))
            r.setAttribute('Id', r.getAttribute('Id') + 'x');
          r.setAttribute('Type', propertyNamespace === strictAppNamespace ? strictAppRelation : group.relation);
          r.setAttribute('Target', path);
          rels.documentElement!.appendChild(r);
        }
        if (!elements(types, ns.types, 'Override').some((e) => e.getAttribute('PartName') === '/' + path)) {
          const o = types.createElementNS(ns.types, 'Override');
          o.setAttribute('PartName', '/' + path);
          o.setAttribute('ContentType', group.type);
          types.documentElement!.appendChild(o);
        }
      }
    }
    if (!patch) return { format, values, signed };
    if (changed.size) {
      changed.set('_rels/.rels', serializeXml(rels));
      changed.set('[Content_Types].xml', serializeXml(types));
    }
    const writer = new ZipFile(),
      chunks: Buffer[] = [];
    const stream = writer.outputStream as Readable;
    let outputSize = 0;
    const output = new Promise<Buffer>((resolve, reject) => {
      stream.on('data', (chunk: Buffer) => {
        outputSize += chunk.length;
        if (outputSize > expandedLimit) {
          stream.destroy(new Error('生成文件大小超过限制'));
          return;
        }
        chunks.push(chunk);
      });
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', reject);
    });
    // Read sequentially with an actual output cap; never extract to the filesystem.
    try {
      for (const [name, entry] of zip.entries) {
        if (name.endsWith('/')) {
          writer.addEmptyDirectory(name);
          continue;
        }
        const data = changed.get(name) ?? (await zip.read(name, expandedLimit));
        writer.addBuffer(data!, name, { mtime: entry.getLastModDate() });
        changed.delete(name);
      }
      for (const [name, data] of changed) writer.addBuffer(data, name);
      writer.end();
    } catch (error) {
      stream.destroy();
      void output.catch(() => {});
      throw error;
    }
    return { format, values, signed, bytes: await output };
  } finally {
    zip.close();
  }
}
