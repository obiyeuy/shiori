import type { RequestHandler } from '@sveltejs/kit';
import { publicPaths, type PublicType } from '../../../../../lib/content/public.js';
import { getContentStore } from '../../../../../lib/server/content/store.js';
import { imageResponse } from '../../../../../lib/server/content/assets.js';
import { validSlug } from '../../../../../lib/server/content/frontmatter.js';

const notFoundHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff'
};

export const GET: RequestHandler = async ({ params, request }) => {
  const type = (Object.keys(publicPaths) as PublicType[]).find((type) => publicPaths[type] === params.type);
  if (!type || !params.slug || !validSlug(params.slug))
    return new Response('Not Found', { status: 404, headers: notFoundHeaders });
  const snapshot = await getContentStore().getSnapshot();
  const document = snapshot.documents.find((doc) => doc.row.type === type && doc.row.slug === params.slug);
  if (!document) return new Response('Not Found', { status: 404, headers: notFoundHeaders });
  return imageResponse(document.asset, params.file ?? '', request);
};
export const HEAD = GET;
