export type SceneMode = 'home' | 'section' | 'detail';
export function shouldTypeHomeTitle(mode: SceneMode, reducedMotion: boolean) {
  return mode === 'home' && !reducedMotion;
}
