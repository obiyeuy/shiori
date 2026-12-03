import { ZipFile } from 'yazl';
import { createHash } from 'node:crypto';
import type { ClippingCard, ClippingVersion } from '../../clippings/types.js';
import { readRemote, type RemoteReader } from './fetch.js';
import { renderMarkdown } from '../markdown/render.js';

export async function exportClipping(
  clipping: ClippingCard,
  version: ClippingVersion,
  read: RemoteReader = readRemote
) {
  const zip = new ZipFile();
  let markdown = version.body_markdown;
  const failures: { source: string; error: string }[] = [];
  let total = 0;
  const files: { name: string; bytes: Buffer }[] = [];
  const replacements: [string, string][] = [];
  for (const [index, image] of version.manifest.images.entries()) {
    if (image.state !== 'ready' || !image.url) {
      failures.push({ source: image.source, error: image.error || '收藏时尚未保存图片' });
      continue;
    }
    try {
      const remote = await read(image.url, 20 * 1024 * 1024);
      total += remote.bytes.length;
      if (total > 100 * 1024 * 1024) throw new Error('导出图片总量超过 100 MiB');
      if (createHash('sha256').update(remote.bytes).digest('hex') !== image.sha256)
        throw new Error('图床图片校验值与收藏时不一致');
      const extension: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'image/avif': 'avif'
      };
      const name = `images/${index + 1}.${extension[image.mime || ''] || 'bin'}`;
      files.push({ name, bytes: remote.bytes });
      markdown = markdown.split(image.url).join(name);
      replacements.push([image.url, name]);
    } catch (e) {
      failures.push({ source: image.source, error: e instanceof Error ? e.message : '导出图片失败' });
    }
  }
  if (failures.length) {
    // A supposedly complete offline export must not silently depend on missing remote images.
    throw new Error(
      `完整导出未完成：${failures.length} 张图片尚未保存或无法从图床校验下载。请先补全图片，也可单独下载原始快照。`
    );
  }
  const metadata = {
    format: 1,
    source: clipping.source_url,
    canonicalUrl: clipping.canonical_url,
    title: version.title,
    author: version.author,
    collectedAt: version.created_at,
    collection: clipping.collection,
    tags: clipping.tags,
    manifest: version.manifest
  };
  const intro = `# ${version.title.replace(/[\r\n]/g, ' ')}\n\n来源：${clipping.source_url}\n\n原作者：${version.author || '见来源'}\n\n保存时间：${version.created_at}\n\n`;
  let html = (await renderMarkdown(version.body_markdown, 'preview')).html;
  for (const [remote, local] of replacements) html = html.split(remote.replaceAll('&', '&amp;')).join(local);
  const escape = (s: string) =>
    s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  files.push(
    { name: 'article.md', bytes: Buffer.from(intro + markdown) },
    {
      name: 'index.html',
      bytes: Buffer.from(
        `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(version.title)}</title><style>body{max-width:820px;margin:40px auto;padding:0 20px;font-family:serif;line-height:1.8;overflow-wrap:anywhere}img{max-width:100%;height:auto}pre,.table-scroll{overflow:auto}table{border-collapse:collapse}td,th{border:1px solid #aaa;padding:8px}</style><h1>${escape(version.title)}</h1><p>原作者：${escape(version.author)} · 保存于 ${escape(String(version.created_at))}</p><p><a href="${escape(clipping.source_url)}">原文链接</a></p>${html}</html>`
      )
    },
    { name: 'metadata.json', bytes: Buffer.from(JSON.stringify(metadata, null, 2)) },
    { name: 'snapshot.json', bytes: Buffer.from(JSON.stringify(version.raw_snapshot, null, 2)) },
    { name: 'notes.md', bytes: Buffer.from(clipping.notes) },
    {
      name: 'README.txt',
      bytes: Buffer.from(
        '打开 index.html 离线阅读。article.md 为正文，images/ 为图床图片副本，snapshot.json 为抓取时原始内容；metadata.json 包含来源及范围。普通外链、视频和附件不包含在此包内。\n'
      )
    }
  );
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    zip.outputStream.on('data', (chunk: Buffer) => chunks.push(chunk));
    zip.outputStream.on('error', reject);
    zip.on('error', reject);
    zip.outputStream.on('end', () => resolve(Buffer.concat(chunks)));
    for (const file of files) zip.addBuffer(file.bytes, file.name);
    zip.end();
  });
}
