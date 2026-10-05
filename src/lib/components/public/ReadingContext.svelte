<script lang="ts">
 import {onMount} from 'svelte';
 import {extractHeadings,readingProgress,uniqueNavigation,type Heading,type NavigationItem} from './reading-context';
 import {publicHref,type PublicType} from '$lib/content/public';
 let {html,currentId,navigation,mode='all',outlineOpen=false}:{outlineOpen?:boolean;mode?:'all'|'outline'|'related';html:string;currentId:string;navigation:{series:null|{id:string;name:string;total:number;previous:NavigationItem|null;next:NavigationItem|null};previous:NavigationItem|null;next:NavigationItem|null;related:NavigationItem[]}}=$props();
 const headings=$derived(extractHeadings(html));
 const nearby=$derived(uniqueNavigation(currentId,[...(navigation.series?[navigation.series.previous,navigation.series.next]:[]),navigation.previous,navigation.next].filter(Boolean) as NavigationItem[]));
 const related=$derived(uniqueNavigation(currentId,navigation.related).filter(item=>!nearby.some(other=>other.content_id===item.content_id)));
 let progress=$state<number|null>(null);
 onMount(()=>{const update=()=>{const el=document.getElementById('reading-body');if(!el){progress=null;return;}const rect=el.getBoundingClientRect();progress=readingProgress(window.scrollY+rect.top,window.scrollY+rect.bottom,window.scrollY+window.innerHeight*.35);};update();window.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update);return()=>{window.removeEventListener('scroll',update);window.removeEventListener('resize',update);};});
 const href=(item:NavigationItem)=>publicHref(item.type as PublicType,item.slug);
</script>
{#if (mode!=='related'&&headings.length) || (mode!=='outline'&&(navigation.series || nearby.length || related.length))}
<aside class="reading-context" aria-label="阅读上下文">
 {#if mode!=='related'&&headings.length}<details class="outline" open={outlineOpen}><summary><div class="context-head"><p class="kicker">文章目录</p>{#if progress!==null}<span>{progress}%</span>{/if}</div></summary><nav aria-label="文章目录">{#each headings as heading}<a class:sub={heading.level===3} href={`#${heading.id}`}>{heading.text}</a>{/each}</nav></details>{/if}
 {#if mode!=='outline'&&navigation.series}<section><p class="kicker">所属系列</p><a href={`/series/${navigation.series.id}`}>{navigation.series.name}</a><small>{navigation.series.total} 篇公开内容</small></section>{/if}
 {#if mode!=='outline'&&nearby.length}<section><p class="kicker">继续阅读</p>{#each nearby as item}<a href={href(item)}>{item.title||item.summary}</a>{/each}</section>{/if}
 {#if mode!=='outline'&&related.length}<section><p class="kicker">相关推荐</p>{#each related.slice(0,3) as item}<a href={href(item)}>{item.title||item.summary}</a>{/each}</section>{/if}
</aside>
{/if}
<style>
.reading-context{display:grid;gap:14px;margin:14px 0 0;font-family:var(--font-display)}.reading-context>section,.outline{min-width:0;padding:18px 20px;border-radius:16px;background:var(--content-card)}.context-head{display:flex;justify-content:space-between;align-items:center;gap:12px}.kicker{margin:0 0 8px;padding-left:10px;border-left:3px solid var(--primary);color:var(--text);font:700 .875rem/1.4 var(--font-display)}.context-head .kicker{margin:0}.context-head span{font-size:.7rem;color:var(--muted)}summary{cursor:pointer;min-height:44px;display:flex;align-items:center}.context-head{width:100%}summary::marker{color:var(--primary)}nav{display:grid;gap:2px;padding-top:8px}a{display:block;min-height:44px;padding:10px 0;color:var(--text);text-decoration:none;font:.8rem/1.55 var(--font-display);overflow-wrap:anywhere}a:hover{color:var(--primary)}a.sub{padding-left:12px;color:var(--muted)}small{display:block;color:var(--muted);font:.7rem/1.5 var(--font-display);margin-top:4px}
@media(max-width:760px){.reading-context{gap:10px}.reading-context>section,.outline{padding:15px 16px}}
</style>
