import type { RenderedDocument, MediaReference } from '../markdown/render.js';

export type PreflightResult = {
  ok: boolean;
  errors: { field: string; message: string }[];
  summary: string;
  document: RenderedDocument;
  media: MediaReference[];
  alreadyPublic: string[];
};
export class PreflightError extends Error {}
