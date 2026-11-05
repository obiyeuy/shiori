/** Uploads remain private; publication preflight decides display authorization. */
export async function uploadInlineImage(file: File, request: typeof fetch = fetch): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(file.type))
    throw new Error('请选择 JPG、PNG、WebP、GIF 或 AVIF 图片');
  const response = await request('/workspace/uploads', {
    method: 'POST',
    headers: { 'x-file-name': encodeURIComponent(file.name), 'content-type': file.type },
    body: file
  });
  const result = await response.json();
  if (!response.ok || result.state !== 'ready' || !result.key)
    throw new Error(result.error ?? '图片处理尚未完成，请在图片库查看');
  const alt = file.name.replace(/[[\]\\\r\n]/g, ' ');
  return `![${alt}](media:${result.key})`;
}
