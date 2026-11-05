import { getDb } from '$lib/server/db/client';
import { rssDocument } from '$lib/server/public-feed';
import { runtimeConfigFromEnv } from '$lib/server/config';
import type { RequestHandler } from './$types';
export const GET: RequestHandler = async () =>
  new Response(await rssDocument(getDb(), runtimeConfigFromEnv().publicSiteUrl), {
    headers: {
      'content-type': 'application/rss+xml; charset=utf-8',
      'cache-control': 'public, max-age=300, stale-while-revalidate=600'
    }
  });
