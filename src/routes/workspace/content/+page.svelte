<script lang="ts">
 import {publicLabels,publicHref,type PublicType} from '$lib/content/public';
 let {data,form}=$props();
 const editingLabels={changed:'有未发布修改',same:'与公开版一致',draft:'未发布草稿'} as const;
 const scheduleLabels={pending:'排期中',running:'执行中',retrying:'等待重试',failed:'排期失败'} as const;
 const statusLabel=(item:{public_version_id:string|null;first_published_at:string|null})=>item.public_version_id?'已公开':item.first_published_at?'已撤回':'未发布';
 const typeLabel=(type:string)=>publicLabels[type as PublicType]??type;
 const date=(value:Date|string|null)=>value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'尚未保存';
 const activeFilters=$derived(!!(data.filter.q||data.filter.type||data.filter.editing||data.filter.schedule||data.filter.tags.length||data.filter.archived==='yes'));
 function statusHref(published:string){const query=new URLSearchParams(pageHref(1).slice(1));query.delete('published');if(published)query.set('published',published);return '?'+query;}
 function pageHref(page:number){
  const q=new URLSearchParams();
  for(const [key,value] of Object.entries(data.filter)){
   if(Array.isArray(value)){for(const id of value)q.append('tag',id);}
   else if(value!==undefined&&value!=='')q.set(key,String(value));
  }
  q.set('page',String(page));
  return '?'+q;
 }
</script>

<svelte:head><title>内容管理 · 站长工作台</title></svelte:head>

<main class="content-page">
 <header class="page-heading">
  <div>
   <p class="eyebrow">WRITING DESK / CONTENT</p>
   <h1>内容管理</h1>
   <p class="lead">从草稿到公开发布，所有内容都在这里继续推进。</p>
  </div>
  <a class="outline-action" href="/workspace">返回概览 <span aria-hidden="true">↗</span></a>
 </header>

 {#if form?.error}<p class="notice error" role="alert">{form.error}</p>{/if}
 {#if form?.success}<p class="notice" role="status">{form.success}</p>{/if}

 <section class="writing-hero" aria-labelledby="create-content-title">
  <div><h2 id="create-content-title">你的内容库</h2><p>接着写，或开启一篇新草稿。</p></div>
  <form class="create-form" method="post" action="?/create">
   <label class="sr-only" for="create-type">内容类型</label>
   <div class="create-controls"><select id="create-type" name="type">{#each Object.entries(publicLabels) as [value,label]}<option {value}>{label}</option>{/each}</select><button class="primary" type="submit">＋ 新建内容</button></div>
  </form>
 </section>
 <nav class="status-tabs" aria-label="公开状态">
  <a class:current={!data.filter.published} href={statusHref('')}>全部内容</a>
  <a class:current={data.filter.published==='no'} href={statusHref('no')}>草稿与撤回</a>
  <a class:current={data.filter.published==='yes'} href={statusHref('yes')}>已公开</a>
 </nav>
 <div class="content-layout">
  <details class="filter-panel panel" open={activeFilters}>
   <summary id="filter-title">搜索与筛选 <span>{activeFilters?'有已应用条件':'关键词、类型、标签与排期'}</span></summary>
   <form class="filters" method="get">
    <label>关键词<input name="q" value={data.filter.q} maxlength="100" placeholder="搜索标题或正文" /></label>
    <div class="filter-grid">
     <label>类型<select name="type" value={data.filter.type??''}><option value="">全部类型</option>{#each Object.entries(publicLabels) as [value,label]}<option {value}>{label}</option>{/each}</select></label>
     <label>公开状态<select name="published" value={data.filter.published??''}><option value="">全部状态</option><option value="yes">已公开</option><option value="no">未发布或已撤回</option></select></label>
     <label>编辑状态<select name="editing" value={data.filter.editing??''}><option value="">全部编辑状态</option><option value="changed">有未发布修改</option><option value="same">与公开版一致</option><option value="draft">未发布草稿</option></select></label>
     <label>排期<select name="schedule" value={data.filter.schedule??''}><option value="">全部排期</option><option value="none">无活动排期</option><option value="pending">待执行</option><option value="running">执行中</option><option value="retrying">重试中</option><option value="failed">失败</option></select></label>
    </div>
    <label>归档<select name="archived" value={data.filter.archived??'no'}><option value="no">未归档</option><option value="yes">已归档</option><option value="all">全部内容</option></select></label>
    {#if data.tags.length}
     <fieldset><legend>标签（任一匹配）</legend><div class="tag-list">{#each data.tags as tag}<label class="check"><input type="checkbox" name="tag" value={tag.id} checked={data.filter.tags.includes(tag.id)} />{tag.name}</label>{/each}</div></fieldset>
    {/if}
    <button class="filter-submit" type="submit">应用筛选 <span aria-hidden="true">→</span></button>
   </form>
  </details>

  <section class="content-results" aria-labelledby="results-title">
   <div class="results-heading">
    <div><h2 id="results-title">{data.total} 条内容</h2></div>
    <p class="results-page">第 {data.page} 页</p>
   </div>
   {#if data.items.length}
    <div class="content-list editorial-list">
     {#each data.items as item}
      <article class="content-card">
       <div class="card-topline"><div class="card-labels"><span class="type-label">{typeLabel(item.type)}</span><span class:published={!!item.public_version_id} class:withdrawn={!item.public_version_id&&!!item.first_published_at} class="state-label">{statusLabel(item)}</span>{#if item.archived}<span class="muted-label">已归档</span>{/if}{#if item.schedule_status}<span class:failed={item.schedule_status==='failed'} class="schedule-label">{scheduleLabels[item.schedule_status as keyof typeof scheduleLabels]??item.schedule_status}</span>{/if}</div><time datetime={item.updated_at?new Date(item.updated_at).toISOString():undefined}>{date(item.updated_at)}</time></div>
       <h3><a href={`/workspace/content/${item.id}/edit`}>{item.title||'未命名内容'}</a></h3>
       <p class="card-meta"><span>{editingLabels[item.editing as keyof typeof editingLabels]??item.editing}</span><span>修订 {item.revision??'—'}</span><span>首次公开 {item.first_published_at?date(item.first_published_at):'—'}</span></p>
       <footer class="card-actions">
        <a class="primary-link" href={`/workspace/content/${item.id}/edit`}>继续编辑 <span aria-hidden="true">→</span></a>
        {#if item.public_version_id&&item.slug}<a href={publicHref(item.type as PublicType,item.slug)} target="_blank" rel="noopener noreferrer">查看公开页 ↗</a>{/if}
        <a href={`/workspace/content/${item.id}/publish`}>发布管理</a>
        {#if item.schedule_id}<a href={`/workspace/schedules/${item.schedule_id}`}>处理排期</a>{/if}
        <form method="post" action="?/archive"><input type="hidden" name="id" value={item.id}/><input type="hidden" name="archived" value={item.archived?'no':'yes'}/><button class="quiet-button" type="submit">{item.archived?'取消归档':'归档'}</button></form>
       </footer>
      </article>
     {/each}
    </div>
   {:else}
    <div class="empty-state panel"><span class="empty-mark" aria-hidden="true">✦</span><h3>这里还没有匹配内容</h3><p>换一个筛选条件，或者直接建立一篇新草稿。</p><a class="primary-link" href="/workspace/content">清除筛选</a></div>
   {/if}
   <nav class="pagination" aria-label="内容分页">{#if data.page>1}<a href={pageHref(data.page-1)}>← 上一页</a>{/if}<span>第 {data.page} / {Math.max(1,Math.ceil(data.total/20))} 页</span>{#if data.page*20<data.total}<a href={pageHref(data.page+1)}>下一页 →</a>{/if}</nav>
  </section>
 </div>
</main>

<style>
 .content-page{max-width:1120px!important;min-width:0}.page-heading{display:flex;align-items:center;justify-content:space-between;gap:20px;margin-bottom:26px}.eyebrow{margin:0 0 8px;color:var(--muted);font:.65rem/1.4 var(--font-mono);letter-spacing:.12em}.page-heading h1{margin:0;font-size:2rem;letter-spacing:-.035em}.lead{margin:8px 0 0;color:var(--muted);font-size:.9rem}.outline-action{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:8px 12px;border:1px solid var(--line);border-radius:8px;color:var(--focus);font-size:.8rem;text-decoration:none}.notice{margin:0 0 18px}.error{color:var(--error)}
 .writing-hero{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:20px 0;border-top:1px solid var(--line)}.writing-hero h2{margin:0;font-size:1.1rem}.writing-hero p{margin:4px 0 0;color:var(--muted);font-size:.8rem}.create-form{margin:0;min-width:0}.create-controls{display:flex;gap:8px}.create-controls select{width:130px;background:var(--surface);font-size:.85rem}.create-controls button{white-space:nowrap;font-size:.85rem}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 .status-tabs{display:flex;gap:24px;border-bottom:1px solid var(--line);margin-bottom:18px;overflow-x:auto}.status-tabs a{display:flex;align-items:center;min-height:48px;border-bottom:2px solid transparent;color:var(--muted);font-size:.85rem;text-decoration:none;white-space:nowrap}.status-tabs a.current{border-color:var(--primary);color:var(--focus);font-weight:700}
 .content-layout{display:grid;gap:18px}.panel{background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:none}.filter-panel{padding:0 16px}.filter-panel summary{min-height:48px;cursor:pointer;padding:12px 0;font-size:.83rem;font-weight:700}.filter-panel summary span{margin-left:10px;color:var(--muted);font-size:.76rem;font-weight:400}.filters{display:grid;grid-template-columns:1fr 180px;gap:14px;padding:4px 0 16px}.filters label{display:grid;gap:5px;margin:0;color:var(--muted);font-size:.76rem}.filters input,.filters select{font-size:.82rem}.filter-grid{grid-column:1/-1;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.filters fieldset{grid-column:1/-1;margin:0;padding:12px 0 0;border:0;border-top:1px solid var(--line)}.filters legend{color:var(--muted);font-size:.76rem}.tag-list{display:flex;flex-wrap:wrap;gap:4px 18px}.filters label.check{display:flex;align-items:center;gap:7px;min-height:44px;color:var(--text)}.filters label.check input{width:auto}.filter-submit{align-self:end;grid-column:2;grid-row:1;font-size:.8rem;background:var(--soft);color:var(--focus);border-color:var(--soft-strong)}
 .results-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px}.results-heading h2{margin:0;color:var(--muted);font-size:.8rem;font-weight:400}.results-page{margin:0;color:var(--muted);font:.72rem var(--font-mono)}.content-list{border-top:1px solid var(--line)}.content-card{padding:18px 0;border-bottom:1px solid var(--line)}.content-card:last-child{border-bottom:0}.content-card:hover{background:color-mix(in srgb,var(--soft) 30%,var(--surface))}.card-topline{display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--muted);font-size:.7rem}.card-labels{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.type-label{color:var(--muted);font-size:.7rem}.state-label,.muted-label,.schedule-label{padding:2px 7px;border-radius:4px;background:var(--soft);color:var(--muted);font-size:.68rem}.state-label.published{background:color-mix(in srgb,var(--success) 10%,var(--surface));color:var(--success)}.state-label.withdrawn{color:var(--warning)}.schedule-label{color:var(--focus)}.schedule-label.failed{color:var(--error)}.content-card time{white-space:nowrap}.content-card h3{margin:8px 0 6px;font-size:1.12rem;line-height:1.4}.content-card h3 a{color:var(--text);text-decoration:none}.content-card h3 a:hover{color:var(--focus)}.card-meta{display:flex;gap:14px;flex-wrap:wrap;margin:0;color:var(--muted);font-size:.73rem}.card-actions{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-top:10px;font-size:.75rem}.card-actions a{display:inline-flex;align-items:center;min-height:44px;color:var(--muted);text-decoration:none}.card-actions a:hover,.card-actions .primary-link{color:var(--focus)}.quiet-button{min-height:44px;padding:6px;border:0;background:none;color:var(--muted);font-size:.75rem}.card-actions form{margin-left:auto}.empty-state{padding:48px 20px;text-align:center}.empty-mark{color:var(--primary)}.empty-state h3{margin:8px 0;font-size:1.1rem}.empty-state p{color:var(--muted);font-size:.85rem}.pagination{display:flex;justify-content:center;align-items:center;gap:18px;margin-top:16px;font-size:.78rem;color:var(--muted)}.pagination a{display:flex;align-items:center;min-height:44px;text-decoration:none}
 @media(max-width:700px){.page-heading{align-items:start}.page-heading .outline-action{display:none}.page-heading h1{font-size:1.7rem}.writing-hero{flex-direction:column;align-items:stretch;gap:14px}.create-controls select{flex:1;width:auto}.filter-panel summary span{display:none}.filters{grid-template-columns:1fr}.filter-grid{grid-template-columns:1fr 1fr}.filters fieldset{grid-column:1}.filter-submit{grid-column:1;grid-row:auto}.card-topline{align-items:start;flex-wrap:wrap}.content-card{padding:16px 0}.card-meta{gap:5px 12px}.card-actions{gap:4px 12px}.card-actions form{margin-left:0}.status-tabs{gap:20px}}
 @media(max-width:390px){.filter-grid{grid-template-columns:1fr}}
</style>
