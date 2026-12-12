import { error } from '@sveltejs/kit';
import { requireOwner } from '$lib/server/auth/require-owner';
import { getClippingStore } from '$lib/server/clippings/fs-store';
import type { PageServerLoad } from './$types';
export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const result = await getClippingStore().get(event.params.id);
  if (!result) throw error(404, '收藏不存在');
  const { clipping, sections, related } = result;
  return {
    clipping,
    sections,
    related,
    clippingContext: {
      posts: sections.map((post) => ({ number: post.number, name: post.name || post.author })),
      related
    }
  };
};
