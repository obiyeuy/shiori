import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

// Unmatched URLs would otherwise fall through to the bare root layout and SvelteKit's default error
// page. Routing them into the (public) group renders PublicError inside the public site chrome.
export const load: PageServerLoad = () => {
  error(404, '页面不存在或链接已变更，可以回到首页或搜索想看的文章。');
};
