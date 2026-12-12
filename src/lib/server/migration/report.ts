import { createHash } from 'node:crypto';

export type ExportImage = {
  path: string;
  root: 'content' | 'unreferenced';
  sha256: string;
  bytes: number;
  clipping: boolean;
};
export type MigrationReport = {
  format: 1;
  exportedAt: string;
  counts: {
    content: number;
    published: number;
    drafts: number;
    clippings: number;
    media: number;
    unpublishedDraftDiffs: number;
  };
  documents: { key: string; path: string; draft: boolean; id: string; rssId: string }[];
  clippings: { slug: string; path: string }[];
  media: { key: string; referenced: boolean; paths: string[]; sha256: string; error?: string }[];
  images: ExportImage[];
  warnings: string[];
  unreferencedRoot: string;
};
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
