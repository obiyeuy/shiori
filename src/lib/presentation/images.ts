export const IMAGE_WIDTHS = [360, 480, 800, 1200, 1600] as const;
export type ImageWidth = (typeof IMAGE_WIDTHS)[number];

function localBitmap(src: string) {
  return /^\/(?:content-assets|clippings-assets)\/[^?#]+\.(?:jpe?g|png|webp|avif)(?:\?[^#]*)?$/i.test(src);
}

/** Keep external images and animated GIFs intact. Version parameters survive every size selection. */
export function sizedImage(src: string, width: ImageWidth): string {
  if (!localBitmap(src)) return src;
  const [path, query] = src.split('?');
  const params = new URLSearchParams(query);
  params.set('w', String(width));
  return `${path}?${params}`;
}

export function imageSrcset(src: string, widths: readonly ImageWidth[] = IMAGE_WIDTHS): string | undefined {
  return localBitmap(src) ? widths.map((width) => `${sizedImage(src, width)} ${width}w`).join(', ') : undefined;
}

/** The first rows can be visible before hydration; subsequent rows stay lazy. */
export function coverLoading(index: number, eagerCount = 2): 'eager' | 'lazy' {
  return index < eagerCount ? 'eager' : 'lazy';
}
