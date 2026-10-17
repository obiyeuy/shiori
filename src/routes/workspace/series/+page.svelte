<script lang="ts">
 import SeriesForm from '$lib/components/workspace/SeriesForm.svelte';
 let {data,form}=$props();
 const empty={name:'',description:'',status:'draft',archived:false,members:[]};
</script>

<svelte:head><title>系列 · 站长工作台</title></svelte:head>

<main class="taxonomy-page series-page">
 <header class="page-heading">
  <div>
   <p class="eyebrow">READING ROUTES</p>
   <h1>系列</h1>
   <p class="lead">用顺序组织文章和笔记，让访客沿着同一个主题继续阅读。</p>
  </div>
  <p class="series-count" aria-label={`共 ${data.series.length} 个系列`}><strong>{data.series.length}</strong><span>个系列</span></p>
 </header>

 {#if form?.error}<p class="notice error" role="alert" aria-live="assertive">{form.error}</p>{/if}
 {#if form?.success}<p class="notice success" role="status" aria-live="polite">{form.success}</p>{/if}

 <section class="series-section" aria-labelledby="create-series-title">
  <header class="section-heading">
   <div><p class="section-kicker">01 / CREATE</p><h2 id="create-series-title">新建系列</h2></div>
   <span>保存后可继续编辑成员顺序</span>
  </header>
  {#key JSON.stringify(form?.input)}<SeriesForm value={!form?.input?.id?form?.input??empty:empty} content={data.content}/>{/key}
 </section>

 <section class="series-directory" aria-labelledby="series-directory-title">
  <header class="section-heading">
   <div><p class="section-kicker">02 / DIRECTORY</p><h2 id="series-directory-title">现有系列</h2></div>
   <span>按名称排序 · 逐项保存</span>
  </header>
  {#if data.series.length}
   <div class="series-list">
    {#each data.series as series,index (series.id)}
     <article class="series-entry" aria-labelledby={`series-${series.id}`}>
      <header class="series-entry-heading">
       <span class="series-index" aria-hidden="true">{String(index+1).padStart(2,'0')}</span>
       <div class="series-entry-title"><h3 id={`series-${series.id}`}>{series.name}</h3><span class:public={series.status==='public'} class="series-status">{series.status==='public'?'公开':'草稿'}{series.archived?' · 已归档':''}</span></div>
      </header>
      {#key JSON.stringify([series,form?.input])}<SeriesForm value={form?.input?.id===series.id?form.input:series} content={data.content}/>{/key}
     </article>
    {/each}
   </div>
  {:else}
   <p class="empty-state" role="status" aria-live="polite">尚无系列。先创建一个主题，再添加文章或笔记。</p>
  {/if}
 </section>
</main>

<style>
 .taxonomy-page{max-width:1000px!important;min-width:0}
 .page-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:28px;margin-bottom:24px}
 .eyebrow,.section-kicker{margin:0;color:var(--muted);font:600 .62rem/1.4 var(--font-mono);letter-spacing:.15em}
 .page-heading h1{margin:7px 0 0;font-size:clamp(1.8rem,4vw,2.5rem)!important;letter-spacing:-.04em}
 .lead{max-width:680px;margin:10px 0 0;color:var(--muted);font-size:.86rem;line-height:1.7}
 .series-count{display:grid;justify-items:end;gap:2px;margin:0;color:var(--muted);white-space:nowrap}
 .series-count strong{color:var(--text);font:600 clamp(2rem,5vw,3rem)/.95 var(--font-accent);letter-spacing:-.06em}
 .series-count span{font-size:.72rem}
 .notice{margin:0 0 20px;padding:11px 13px;border-block:1px solid var(--line);font-size:.8rem}
 .notice.error{color:var(--error)}
 .notice.success{color:var(--success)}
 .series-section,.series-directory{border-top:1px solid var(--line)}
 .series-section{padding-top:22px}
 .section-heading{display:flex;align-items:end;justify-content:space-between;gap:16px;padding-bottom:4px}
 .section-heading h2{margin:6px 0 5px;font-size:1.05rem!important;letter-spacing:-.02em}
 .section-heading>span{color:var(--muted);font-size:.72rem}
 .series-directory{margin-top:20px;padding-top:22px}
 .series-list{border-bottom:1px solid var(--line)}
 .series-entry{padding:20px 0 0;border-top:1px solid var(--line)}
 .series-entry-heading{display:grid;grid-template-columns:42px minmax(0,1fr);gap:12px;align-items:start}
 .series-index{padding-top:7px;color:var(--muted);font:600 .68rem/1 var(--font-mono)}
 .series-entry-title{display:flex;align-items:baseline;justify-content:space-between;gap:14px;min-width:0}
 .series-entry-title h3{margin:0;min-width:0;overflow-wrap:anywhere;font-size:1.05rem;letter-spacing:-.02em}
 .series-status{flex:none;color:var(--muted);font-size:.7rem}
 .series-status.public{color:var(--success)}
 .empty-state{margin:0;padding:25px 0;color:var(--muted);font-size:.82rem}
 @media(max-width:700px){
  .page-heading{align-items:flex-start}
  .section-heading{align-items:flex-start;flex-direction:column;gap:4px}
  .series-entry-title{display:block}
  .series-status{display:block;margin-top:5px}
 }
 @media(max-width:480px){
  .page-heading{display:block}
  .series-count{display:flex;align-items:baseline;justify-content:flex-start;gap:6px;margin-top:18px}
  .series-count strong{font-size:2rem}
  .series-entry-heading{grid-template-columns:28px minmax(0,1fr);gap:8px}
 }
</style>
