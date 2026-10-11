<script lang="ts">

 import {publicLabels} from '$lib/content/public';
 let {data}=$props();
 const operationalRows=$derived([{label:'排期扫描',status:data.scanner},{label:'服务器备份',status:data.backups},{label:'Mac 异地副本',status:data.remote},{label:'评论导出',status:data.comments},{label:'存储容量',status:data.storage}]);
 const operationLabels:Record<string,string>={unconfigured:'未配置','no-record':'尚无记录',running:'进行中',success:'最近一次成功',failure:'最近一次失败',stale:'记录陈旧','read-failure':'读取失败',unknown:'结果待确认'};
 const statusLabels={pending:'待执行',running:'执行中',retrying:'等待重试',failed:'需要处理'} as Record<string,string>;
 const date=(value:Date|string|null)=>value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'暂无记录';
</script>

<svelte:head><title>概览 · 站长工作台</title></svelte:head>

<main class="dashboard">
 <header class="page-heading">
  <div>
   <p class="eyebrow">WRITING DESK / OVERVIEW</p>
   <h1>写作概览</h1>
   <p class="lead">接着写下去，也看看即将发布的内容。</p>
  </div>
  <a class="outline-action" href="/">查看公开站 <span aria-hidden="true">↗</span></a>
 </header>

 <section class="writing-hero" aria-labelledby="quick-create-title">
  <div class="hero-copy">
   <p class="eyebrow">快捷创建 / QUICK START</p>
   <h2 id="quick-create-title">开启新草稿</h2>
   <p>文章、笔记或一条近况。</p>
  </div>
  <form class="create-form" method="post" action="/workspace/content?/create">
   <label for="create-type">内容类型</label>
   <div class="create-controls">
    <select id="create-type" name="type">
     {#each Object.entries(publicLabels).filter(([value])=>['article','note','moment','project'].includes(value)) as [value,label]}
      <option {value}>{label}</option>
     {/each}
    </select>
    <button class="primary" type="submit">开始写作 <span aria-hidden="true">→</span></button>
   </div>

  </form>
 </section>

 <section class="stats" aria-label="内容概览">
  <a class="stat-card accent" href="/workspace/content?published=no"><span>未公开内容</span><strong>{data.counts.drafts}</strong><small>继续编辑 <span aria-hidden="true">→</span></small></a>
  <a class="stat-card" href="/workspace/content"><span>未归档内容</span><strong>{data.counts.total}</strong><small>查看全部 <span aria-hidden="true">→</span></small></a>
  <a class="stat-card" href="/workspace/content?published=yes"><span>已公开</span><strong>{data.counts.published}</strong><small>浏览公开内容 <span aria-hidden="true">→</span></small></a>
  <a class="stat-card warning" href="/workspace/schedules"><span>待处理排期</span><strong>{data.counts.overdue}</strong><small>查看排期 <span aria-hidden="true">→</span></small></a>
 </section>

 <section class="writing-grid">
  <div class="panel draft-panel">
   <div class="section-heading"><div><p class="eyebrow">IN PROGRESS</p><h2>最近草稿</h2></div><a href="/workspace/content">全部内容 <span aria-hidden="true">→</span></a></div>
   {#if data.drafts.length}
    <div class="draft-list editorial-list">
     {#each data.drafts as draft,index}
      <a class="draft-row" href={`/workspace/content/${draft.id}/edit`}>
       <span class="draft-index">{String(index+1).padStart(2,'0')}</span>
       <span class="draft-main"><strong>{draft.title}</strong><small>最后编辑 {date(draft.updated_at)}</small></span>
       <span class="draft-arrow" aria-hidden="true">↗</span>
      </a>
     {/each}
    </div>
   {:else}
    <div class="empty-state"><strong>还没有草稿</strong><p>写下第一段内容，让这个工作台开始运转。</p><a class="text-action" href="/workspace/content">创建第一篇 →</a></div>
   {/if}
  </div>

  <div class="panel schedule-panel">
   <div class="section-heading"><div><p class="eyebrow">NEXT UP</p><h2>发布队列</h2></div><a href="/workspace/schedules">管理排期 <span aria-hidden="true">→</span></a></div>
   {#if data.upcoming.length}
    <div class="schedule-list publish-queue">
     {#each data.upcoming as schedule}
      <a class="schedule-row" href={`/workspace/schedules/${schedule.id}`}>
       <span class="schedule-date"><strong>{new Date(schedule.run_at).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric',timeZone:'Asia/Shanghai'})}</strong><small>{new Date(schedule.run_at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai'})}</small></span>
       <span class="schedule-main"><strong>{statusLabels[schedule.status]??schedule.status}</strong><small>打开排期详情</small></span>
       <span class="draft-arrow" aria-hidden="true">→</span>
      </a>
     {/each}
    </div>
   {:else}
    <div class="empty-state"><strong>近期没有排期</strong><p>准备好后，可以为内容设置定时发布。</p><a class="text-action" href="/workspace/content">选择内容 →</a></div>
   {/if}
  </div>
 </section>

 <details class="status-section">
  <summary>运行状态 <span>备份、排期与存储</span></summary>
  <div class="operations">
   {#each operationalRows as {label,status}}
    <div><strong>{label}</strong><span>{operationLabels[status.state]}</span></div>
   {/each}
  </div><a href="/workspace/operations">查看完整运行记录 →</a>
 </details>

 <section class="panel services-panel">
  <div class="section-heading"><div><p class="eyebrow">SHORTCUTS</p><h2>服务入口</h2></div><a href="/workspace/services">管理服务 <span aria-hidden="true">→</span></a></div>
  {#if data.services.length}
   <div class="service-list">{#each data.services as service}<a href={service.url} target="_blank" rel="noopener noreferrer"><span><strong>{service.name}</strong><small>{service.status} · 更新于 {new Date(service.status_updated_at).toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})}</small></span></a>{/each}</div>
  {:else}
   <div class="empty-service"><p>还没有常用服务入口。</p><a class="text-action" href="/workspace/services">添加第一个服务 →</a></div>
  {/if}
 </section>
</main>

<style>
 .dashboard{max-width:1120px!important;min-width:0}.page-heading{display:flex;align-items:center;justify-content:space-between;gap:20px;margin-bottom:22px}.eyebrow{margin:0 0 7px;color:var(--muted);font:.6rem/1.4 var(--font-mono);letter-spacing:.12em}.page-heading h1{margin:0;font-size:1.7rem;letter-spacing:-.035em}.lead{margin:7px 0 0;color:var(--muted);font-size:.82rem}.outline-action,.section-heading>a,.text-action{display:inline-flex;align-items:center;min-height:42px;color:var(--focus);font-size:.74rem;text-decoration:none}.outline-action{padding:8px 12px;border:1px solid var(--line);border-radius:8px}
 .writing-hero{display:grid;grid-template-columns:1fr auto;align-items:center;gap:24px;padding:20px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);margin-bottom:22px}.hero-copy .eyebrow{display:none}.hero-copy h2{margin:0;font-size:1rem}.hero-copy p{margin:5px 0 0;color:var(--muted);font-size:.74rem}.create-form{min-width:0}.create-form label{font-size:.66rem;color:var(--muted);margin:0 0 5px}.create-controls{display:flex;gap:8px}.create-controls select{width:130px;font-size:.8rem}.create-controls button{white-space:nowrap;font-size:.8rem}
 .stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;margin-bottom:34px}.stat-card{display:grid;gap:6px;padding:0 20px;border-left:1px solid var(--line);color:var(--text);text-decoration:none}.stat-card:first-child{padding-left:0;border-left:0}.stat-card>span{color:var(--muted);font-size:.7rem}.stat-card strong{font:500 1.65rem/1.15 var(--font-accent)}.stat-card small{color:var(--muted);font-size:.66rem}.stat-card:hover strong{color:var(--focus)}.stat-card.warning strong{color:var(--warning)}
 .writing-grid{display:grid;grid-template-columns:1.5fr 1fr;gap:32px;margin-bottom:32px}.panel{padding:0;border:0;border-radius:0;background:transparent;box-shadow:none}.section-heading{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:8px}.section-heading h2{margin:0;font-size:1rem}.section-heading .eyebrow{font-size:.56rem;margin-bottom:5px}.section-heading>a{font-size:.68rem;white-space:nowrap}.draft-list,.schedule-list,.service-list{border-top:1px solid var(--line)}.draft-row,.schedule-row{display:flex;align-items:center;gap:12px;min-height:70px;padding:11px 0;border-bottom:1px solid var(--line);color:var(--text);text-decoration:none}.draft-row:hover,.schedule-row:hover{color:var(--focus)}.draft-index{font:.66rem var(--font-mono);color:var(--muted)}.draft-main,.schedule-main{display:grid;gap:4px;min-width:0;flex:1}.draft-main strong,.schedule-main strong{font-size:.82rem;line-height:1.5;overflow-wrap:anywhere}.draft-main small,.schedule-main small,.schedule-date small{color:var(--muted);font-size:.66rem}.draft-arrow{color:var(--muted)}.schedule-date{display:grid;gap:4px;min-width:54px;border-right:1px solid var(--line);padding-right:12px}.schedule-date strong{font-size:.82rem}.empty-state{display:grid;align-content:center;gap:8px;min-height:160px;padding:20px 0;border-top:1px solid var(--line);text-align:left;color:var(--muted);font-size:.76rem}.empty-state strong{color:var(--text)}.empty-state p{margin:0}
 .status-section{padding:0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);margin-bottom:30px}.status-section summary{cursor:pointer;min-height:52px;padding:14px 0;font-size:.85rem}.status-section summary span{margin-left:12px;color:var(--muted);font-size:.72rem}.operations{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:8px 0}.operations>div{display:flex;justify-content:space-between;gap:10px;font-size:.78rem}.operations strong{font-weight:400}.operations span{color:var(--muted)}.status-section>a{display:inline-flex;align-items:center;min-height:44px;font-size:.75rem}.service-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 24px}.service-list a{display:flex;align-items:center;justify-content:space-between;min-height:66px;border-bottom:1px solid var(--line);color:var(--text);text-decoration:none}.service-list a>span:first-child{display:grid;gap:4px}.service-list strong{font-size:.88rem}.service-list small{font-size:.7rem;color:var(--muted)}.empty-service{display:flex;align-items:center;justify-content:space-between;gap:16px;border-top:1px solid var(--line);padding:12px 0;color:var(--muted);font-size:.8rem}.empty-service p{margin:0}
 @media(max-width:700px){.page-heading .outline-action{display:none}.page-heading h1{font-size:1.7rem}.writing-hero{grid-template-columns:1fr;gap:14px}.create-controls select{flex:1;width:auto}.stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 0;margin-bottom:30px}.stat-card:nth-child(3){padding-left:0;border-left:0}.writing-grid{grid-template-columns:1fr;gap:28px}.service-list{grid-template-columns:1fr}.operations{grid-template-columns:1fr}.empty-service{align-items:start;flex-direction:column;gap:4px}.section-heading{flex-wrap:wrap}}
</style>
