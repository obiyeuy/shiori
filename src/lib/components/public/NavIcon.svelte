<script lang="ts">
  let { name, size = 18 }: { name: string; size?: number } = $props();
  const paths: Record<string, string> = {
    bookmark: 'M6 3h12v18l-6-4-6 4z',
    calendar: 'M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 14h2 M14 14h2',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2',
    pin: 'M9 3h6 M10 3v5l-4 5v2h12v-2l-4-5V3 M12 15v7',
    music: 'M9 18V5l11-2v13 M9 9l11-2 M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    play: 'M8 4l13 8-13 8z',
    pause: 'M8 4v16 M16 4v16',
    previous: 'M5 4v16 M19 4L7 12l12 8z',
    next: 'M19 4v16 M5 4l12 8-12 8z',
    list: 'M9 5h12 M9 12h12 M9 19h12 M3 5h1 M3 12h1 M3 19h1',
    volume: 'M3 9h4l5-4v14l-5-4H3z M16 8a6 6 0 0 1 0 8 M19 5a10 10 0 0 1 0 14',
    close: 'M6 6l12 12 M18 6L6 18',
    collapse: 'M6 9l6 6 6-6',
    type: 'M3 5h12 M9 5v15 M5 20h8 M15 12h7 M18.5 12v8',
    palette:
      'M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 1.5 1.5 0 0 1 1-2.8H18a4 4 0 0 0 3-4A9 9 0 0 0 12 3 M7 10h.01 M10 7h.01 M15 7h.01 M18 10h.01',
    articles: 'M4 3h12l4 4v14H4z M8 8h4 M8 12h8 M8 16h8',
    notes: 'M4 4h10 M4 4v16h16v-9 M10 14l1-4 8-8 3 3-8 8z',
    moments: 'M21 11a9 9 0 0 1-9 9H4l-3 2 2-6a9 9 0 1 1 18-5 M7 11h.01 M12 11h.01 M17 11h.01',
    projects: 'M3 7h18v14H3z M8 7V3h8v4 M3 12h18 M10 12v3h4v-3',
    tools: 'M14 3a6 6 0 0 0-7 8l-5 6 4 4 6-6a6 6 0 0 0 8-7l-4 4-4-4z',
    resources: 'M3 6h7l2 3h9v11H3z',
    tags: 'M3 3h8l10 10-8 8L3 11z M7 7h.01',
    series: 'M3 4h5v16H3z M10 4h5v16h-5z M17 5l3-1 3 15-3 1z',
    about: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21v-2a8 8 0 0 1 16 0v2',
    search: 'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    more: 'M3 3h6v6H3z M15 3h6v6h-6z M3 15h6v6H3z M15 15h6v6h-6z',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 1v3 M12 20v3 M1 12h3 M20 12h3 M4 4l2 2 M18 18l2 2 M4 20l2-2 M18 6l2-2',
    moon: 'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11',
    system: 'M2 3h20v14H2z M8 22h8 M12 17v5',
    settings: 'M4 3v18 M12 3v18 M20 3v18 M1 8h6 M9 16h6 M17 8h6',
    home: 'M2 10l10-8 10 8 M5 8v13h5v-7h4v7h5V8',
    image: 'M3 3h18v18H3z M3 16l5-5 4 4 4-6 5 7 M8 7h.01',
    shield: 'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z M9 12l2 2 4-4',
    activity: 'M3 12h4l3-8 4 16 3-8h4',
    transfer: 'M7 3v18 M3 7l4-4 4 4 M17 21V3 M13 17l4 4 4-4'
  };
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.7"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"><path d={paths[name] ?? paths.more} /></svg
>

<style>
  svg {
    flex-shrink: 0;
    vertical-align: middle;
  }
</style>
