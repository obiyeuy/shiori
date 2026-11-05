<script lang="ts">
  import { builtinTools } from '$lib/content/builtin-tools';
  import NavIcon from './NavIcon.svelte';
</script>

<section class="builtin-tools" aria-label="在线工具">
  {#each builtinTools as tool}<a class="builtin-tool" href={tool.href}
      ><span class="tool-icon" aria-hidden="true"><NavIcon name="tools" size={22} /></span><span class="tool-copy"
        ><span class="tool-kind">在线工具 · {tool.formats}</span><strong>{tool.title}</strong><span
          >{tool.description}</span
        ></span
      ><span class="tool-arrow" aria-hidden="true">↗</span></a
    >{/each}
</section>

<style>
  .builtin-tools {
    margin: 18px 0 24px;
  }
  .builtin-tool {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 22px 20px;
    border: 1px solid color-mix(in srgb, var(--primary) 22%, var(--line));
    border-radius: 16px;
    background: var(--content-card);
    color: var(--text);
    text-decoration: none;
    min-width: 0;
  }
  .builtin-tool:hover {
    border-color: var(--primary);
  }
  .tool-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 12px;
    background: var(--soft);
    color: var(--primary);
  }
  .tool-copy {
    display: grid;
    gap: 6px;
    min-width: 0;
  }
  .tool-kind {
    color: var(--focus);
    font: 0.7rem/1.6 var(--font-display);
  }
  strong {
    font-size: 1.05rem;
  }
  .tool-copy > span:last-child {
    color: var(--muted);
    font-size: 0.82rem;
    line-height: 1.7;
  }
  .tool-arrow {
    margin-left: auto;
    color: var(--primary);
  }
  @media (max-width: 600px) {
    .builtin-tool {
      padding: 18px 14px;
      gap: 12px;
      align-items: flex-start;
    }
    .tool-icon {
      width: 34px;
      height: 34px;
    }
    .tool-arrow {
      display: none;
    }
  }
</style>
