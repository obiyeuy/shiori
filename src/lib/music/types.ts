export type PlaylistSummary = { id: string; name: string; songCount?: number };
export const RANDOM_PLAYLIST_ID = 'random';
export const randomPlaylist: PlaylistSummary = { id: RANDOM_PLAYLIST_ID, name: '随心听' };
export function validPlaylistId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,199}$/.test(value);
}
