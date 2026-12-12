import type { RequestHandler } from '@sveltejs/kit';
import { getClippingStore } from '../../../../lib/server/clippings/fs-store.js';
import { imageResponse } from '../../../../lib/server/content/assets.js';
import { validSlug } from '../../../../lib/server/content/frontmatter.js';

export const GET: RequestHandler = async (event) => {
  const headers = {
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff'
  };
  if (!event.locals.owner) return new Response('请先登录', { status: 401, headers });
  if (!event.params.slug || !validSlug(event.params.slug)) return new Response('Not Found', { status: 404, headers });
  const snapshot = await getClippingStore().getSnapshot();
  const document = snapshot.documents.find((doc) => doc.clipping.slug === event.params.slug);
  if (!document) return new Response('Not Found', { status: 404, headers });
  return imageResponse(document.asset, event.params.file ?? '', event.request, true);
};
export const HEAD = GET;
