export type MetadataIdentity = { siteName?: string; intro?: string };
export type PublicMetadataInput = {
  siteUrl: string;
  identity?: MetadataIdentity;
  path: string;
  title?: string;
  description?: string;
  type?: 'website' | 'article';
  image?: string | null;
};
export function buildPublicMetadata(input: PublicMetadataInput) {
  const siteName = input.identity?.siteName?.trim() || '个人综合站';
  const title = input.title?.trim();
  const description =
    input.description?.trim() ||
    input.identity?.intro?.trim() ||
    '这里整理文章与笔记，记录近况，分享作品、工具和有用的资源。';
  const origin = new URL(input.siteUrl).origin;
  let canonical = new URL(input.path, origin);
  if (canonical.origin !== origin) canonical = new URL('/', origin);
  canonical.hash = '';
  let image: string | null = null;
  if (input.image)
    try {
      const url = new URL(input.image, origin);
      if (['https:', 'http:'].includes(url.protocol)) image = url.href;
    } catch {
      /* No valid public image was supplied. */
    }
  return {
    title: title && title !== siteName ? `${title} · ${siteName}` : siteName,
    description,
    siteName,
    canonical: canonical.href,
    type: input.type ?? 'website',
    image
  };
}
