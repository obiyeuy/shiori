import site from '../config/site.json';
export type GiscusConfig = { repo: string; repoId: string; categoryId: string };
export function publicGiscusConfig(): GiscusConfig | null {
  const raw = site.giscus;
  if (
    !raw ||
    raw.enabled !== true ||
    typeof raw.repo !== 'string' ||
    !/^[\w.-]+\/[\w.-]+$/.test(raw.repo) ||
    typeof raw.repoId !== 'string' ||
    typeof raw.categoryId !== 'string'
  )
    return null;
  if (!/^[\w=-]{1,200}$/.test(raw.repoId) || !/^[\w=-]{1,200}$/.test(raw.categoryId)) return null;
  return { repo: raw.repo, repoId: raw.repoId, categoryId: raw.categoryId };
}
