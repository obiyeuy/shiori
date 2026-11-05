<script lang="ts">
  import NavIcon from './NavIcon.svelte';
  import {
    dateLabel,
    externalHref,
    externalLabel,
    itemHref,
    itemLabel,
    statusLabel,
    tagsFor,
    typePath,
    type ListingItem
  } from './listing-utils';
  let { items, kind }: { items: ListingItem[]; kind: 'project' | 'tool' | 'resource' } = $props();
</script>

<ul class="directory-list" aria-label={`${kind === 'project' ? '作品' : kind === 'tool' ? '工具' : '资源'}目录`}>
  {#each items as item (item.version_id)}
    <li class="directory-entry">
      <a class="directory-link" href={itemHref(item)}>
        <span class="directory-icon" aria-hidden="true"><NavIcon name={typePath(item)} size={18} /></span>
        <span class="directory-copy"
          ><span class="directory-meta"
            >{dateLabel(item.update_at ?? item.first_published_at ?? item.published_at)} · {item.type === 'project'
              ? statusLabel(item.payload.projectStatus) || '作品'
              : item.type === 'tool'
                ? statusLabel(item.payload.toolStatus, 'tool') || '工具'
                : '资源'}</span
          ><strong>{itemLabel(item)}</strong>{#if item.summary}<span>{item.summary}</span
            >{/if}{#if tagsFor(item).length}<span class="directory-tags"
              >{#each tagsFor(item) as tag}<span>#{tag}</span>{/each}</span
            >{/if}</span
        >
      </a>
      {#if externalHref(item)}<a
          class="directory-external"
          href={externalHref(item)!}
          target="_blank"
          rel="noopener noreferrer"
          >{externalLabel(item)} <span aria-hidden="true">↗</span><span class="sr-only">（在新窗口打开）</span></a
        >{/if}
    </li>
  {/each}
</ul>

<style>
  .directory-list {
    display: grid;
    list-style: none;
    margin: 0;
    padding: 0;
    border-top: 1px solid var(--line);
  }
  .directory-entry {
    display: flex;
    align-items: center;
    gap: 16px;
    min-width: 0;
    padding: 17px 0;
    border-bottom: 1px solid var(--line);
  }
  .directory-link {
    display: flex;
    align-items: flex-start;
    gap: 13px;
    min-width: 0;
    flex: 1;
    color: var(--text);
    text-decoration: none;
  }
  .directory-link:hover strong {
    color: var(--primary);
  }
  .directory-icon {
    display: grid;
    place-items: center;
    flex: none;
    width: 34px;
    height: 34px;
    color: var(--primary);
    border-left: 3px solid var(--primary);
    background: color-mix(in srgb, var(--primary) 7%, var(--content-card));
  }
  .directory-copy {
    display: grid;
    gap: 4px;
    min-width: 0;
  }
  .directory-meta {
    color: var(--muted);
    font: 0.65rem/1.4 var(--font-mono);
  }
  .directory-copy strong {
    font: 600 1rem/1.4 var(--font-display);
    overflow-wrap: anywhere;
  }
  .directory-copy > span:not(.directory-meta):not(.directory-tags) {
    color: var(--muted);
    font: 0.76rem/1.6 var(--font-display);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }
  .directory-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .directory-tags > span {
    padding: 2px 6px;
    background: var(--soft);
    color: var(--muted);
    font: 0.64rem/1.4 var(--font-body);
  }
  .directory-external {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
    min-height: 44px;
    color: var(--focus);
    font: 0.72rem/1.4 var(--font-display);
    text-decoration: none;
    white-space: nowrap;
  }
  .directory-external:hover {
    color: var(--primary);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
  @media (max-width: 620px) {
    .directory-entry {
      align-items: flex-start;
      gap: 8px;
    }
    .directory-external {
      font-size: 0.67rem;
    }
    .directory-icon {
      width: 30px;
      height: 30px;
    }
    .directory-copy strong {
      font-size: 0.94rem;
    }
  }
</style>
