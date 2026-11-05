export type CardCover = { src: string; position?: string };

// Temporary homepage covers for demo records. Clear this map to remove the demo.
// Coordinated anime illustration sources are documented in MAKEINE-SOURCES.md.
export const demoContentCovers: Record<string, CardCover> = {
  'local-demo-0': { src: '/images/anime-demo-covers/summer-rooftop.webp' },
  'local-demo-1': { src: '/images/anime-demo-covers/lemon-summer.webp' },
  'local-demo-2': { src: '/images/anime-demo-covers/komari-library.webp' },
  'local-demo-3': { src: '/images/anime-demo-covers/komari-evening.webp' },
  'local-demo-4': { src: '/images/anime-demo-covers/anna-garden.webp' },
  'local-demo-5': { src: '/images/anime-demo-covers/anna-cafe.webp' },
  'local-demo-6': { src: '/images/anime-demo-covers/garden-notes.webp' },
  'local-demo-7': { src: '/images/anime-demo-covers/afternoon-reading.webp' },
  'local-demo-8': { src: '/images/anime-demo-covers/library-notes.webp' }
};
