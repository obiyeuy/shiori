import { builtinTools } from '../../lib/content/builtin-tools.js';
import { siteIdentity } from '$lib/server/workspace/identity';
import { isPrivateOrigin, runtimeConfigFromEnv } from '$lib/server/config';
import { searchPublic, type SearchPage } from '$lib/server/search/query';
import { publicTags } from '$lib/server/public-queries';
import { getContentStore } from '$lib/server/content/store';
import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
const userFacingSearchErrors = new Set([
  '搜索词最多 100 个字符',
  '最多输入 8 个查询片段',
  '无效页码',
  '无效内容类型',
  '无效标签'
]);
const searchFailureMessage = '搜索服务暂不可用，请保留条件后重试。';
export const load: PageServerLoad = async ({ url, setHeaders, locals }) => {
  setHeaders({ 'cache-control': 'private, no-cache' });
  const input = {
    q: url.searchParams.get('q') ?? '',
    type: url.searchParams.getAll('type'),
    tag: url.searchParams.getAll('tag'),
    page: Number(url.searchParams.get('page') ?? 1)
  };
  if (!Number.isSafeInteger(input.page) || input.page < 1 || input.page > 10000) error(400, '无效页码');
  let result: SearchPage;
  try {
    result = await searchPublic(input);
  } catch (e) {
    result = {
      terms: [],
      total: null,
      page: input.page,
      items: [],
      error: e instanceof Error && userFacingSearchErrors.has(e.message) ? e.message : searchFailureMessage
    };
  }
  let tags: { id: string; name: string; count: number }[] = [];
  let hasTools = builtinTools.length > 0;
  try {
    tags = await publicTags();
    hasTools =
      builtinTools.length > 0 ||
      (await getContentStore().getSnapshot()).documents.some((document) => document.row.type === 'tool');
  } catch {
    /* query error is already rendered; no invented counts */
  }
  const identity = await (async () => {
    try {
      return await siteIdentity();
    } catch {
      return { siteName: '个人综合站' };
    }
  })();
  return {
    input,
    result,
    tags,
    hasTools,
    privateOrigin: isPrivateOrigin(runtimeConfigFromEnv(), url.origin),
    isOwner: Boolean(locals?.owner),
    identity,
    siteUrl: runtimeConfigFromEnv().publicSiteUrl
  };
};
