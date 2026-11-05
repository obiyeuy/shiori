import { queryHref } from '../../presentation/query';
export type SearchConditions = { q: string; type: string[]; tag: string[] };
export function searchPageHref(input: SearchConditions, page: number) {
  return queryHref('/search', { ...input, page: page > 1 ? page : undefined });
}
