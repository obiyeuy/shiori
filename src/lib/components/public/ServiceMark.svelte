<script lang="ts">
  import '$lib/components/public/service-colors.css';
  let { name, category = '其他' }: { name: string; category?: string } = $props();
  const marks: Record<string, string> = {
    AstrBot: 'AB',
    'CLI Proxy API': '>_',
    'CPA Manager Plus': 'C+',
    'CPA Usage Keeper': 'CU',
    'New API': 'N/',
    'Outlook Email Plus': 'O@',
    'Music Ingest': 'MI',
    'Music Tag Web': 'MT',
    Navidrome: 'nd',
    订单汇总: '订单',
    'Zotero PDF2ZH': 'Z文',
    Portainer: 'P',
    SnowLuma: 'SL'
  };
  const mark = $derived(
    marks[name] ?? (name.startsWith('Portainer Agent') ? 'Pa' : name.trim().slice(0, 2).toUpperCase())
  );
</script>

<span class="app-mark service-visual" data-service-category={category} aria-hidden="true"><span>{mark}</span></span>

<style>
  .app-mark {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: 48px;
    height: 48px;
    border: 1px solid var(--app-line);
    border-radius: 14px;
    background: var(--app-tint);
    color: var(--app-ink);
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--content-card) 70%, transparent);
    isolation: isolate;
  }
  .app-mark::after {
    content: '';
    position: absolute;
    inset: 4px;
    border: 1px solid color-mix(in srgb, var(--app-line) 45%, transparent);
    border-radius: 10px;
    z-index: -1;
  }
  .app-mark > span {
    font: 600 1.05rem/1 var(--font-accent);
    letter-spacing: -0.055em;
  }
</style>
