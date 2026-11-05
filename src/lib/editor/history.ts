import type { DraftInput } from '../server/content/types';
export type VersionSummary = { id: string; revision: number; source: string; created_at: string; title: string };
export type VersionHistoryPage = { items: VersionSummary[]; hasMore: boolean; nextCursor: string | null };
export type VersionDetail = VersionSummary & { payload: DraftInput };
