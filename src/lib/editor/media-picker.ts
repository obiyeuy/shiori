export type CoverMedia = {
  key: string;
  name: string;
  mime: string;
  bytes: number;
  public_at: string | null;
  url?: string;
  is_cover: boolean;
  is_content: boolean;
};
export type CoverMediaPage = {
  items: CoverMedia[];
  hasMore: boolean;
  nextOffset: number;
  currentCover: CoverMedia | null;
};
