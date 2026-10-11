<script lang="ts">
 let {data,form}=$props();
 let theme=$derived(form?.theme??data.theme);
 let hue=$state(275);
 $effect(()=>{hue=theme.hue;});
 const presetHues:Record<string,number>={purple:275,blue:235,pink:355,yellow:85,graphite:255};
</script>

<svelte:head><title>公开外观 · 站长工作台</title></svelte:head>

<main class="appearance-page">
 <header class="page-heading">
  <div>
   <p class="eyebrow">PUBLIC SITE / APPEARANCE</p>
   <h1>公开外观</h1>
   <p class="lead">这里的设置只改变访客看到的公开站。工作台始终使用固定的中性编辑界面。</p>
  </div>
  <div class="heading-actions"><a class="secondary-action" href="/workspace/settings">站点设置 <span aria-hidden="true">→</span></a><a class="outline-action" href="/" target="_blank" rel="noopener noreferrer">预览公开站 <span aria-hidden="true">↗</span></a></div>
 </header>

 <div class="scope-line"><span class="scope-dot" aria-hidden="true"></span><strong>当前范围：公开站</strong><span>不会改变后台工作台</span></div>
 {#if form?.error}<p class="notice error" role="alert">{form.error}</p>{/if}
 {#if form?.success}<p class="notice success" role="status">{form.success}</p>{/if}

 <form method="post">
  <section class="setting-section" aria-labelledby="palette-title">
   <div class="section-intro"><p class="section-kicker">01 / PALETTE</p><h2 id="palette-title">品牌颜色</h2><p>选择一个基调，再用色相微调公开站的强调色。</p></div>
   <div class="section-fields palette-fields">
    <label>配色预设<select name="publicAccent" value={theme.accent} onchange={event=>hue=presetHues[event.currentTarget.value]}><option value="purple">墨紫</option><option value="blue">海蓝</option><option value="pink">莓红</option><option value="yellow">琥珀</option><option value="graphite">石墨</option></select></label>
    <label>自定义色相（0–360）<output class="hue-output">{hue}°</output><input name="publicHue" type="range" min="0" max="360" step="1" bind:value={hue} aria-label="自定义色相（0–360）"/></label>
   </div>
  </section>
  <section class="setting-section" aria-labelledby="reading-title">
   <div class="section-intro"><p class="section-kicker">02 / READING</p><h2 id="reading-title">阅读体验</h2><p>设置公开站首次打开时的明暗和首页场景。</p></div>
   <div class="section-fields reading-fields">
    <label>访客默认明暗<select name="publicMode" value={theme.mode}><option value="system">跟随访客系统</option><option value="light">浅色</option><option value="dark">深色</option></select></label>
    <label class="check"><input type="checkbox" name="sceneBackground" value="yes" checked={theme.sceneBackground}/><span>显示首页场景背景</span></label>
   </div>
  </section>
  <footer class="form-footer"><p>保存公开外观需要最近 10 分钟内重新认证。<a href="/workspace/security">前往账号安全</a></p><button class="primary" type="submit">保存公开外观</button></footer>
 </form>
</main>

<style>
 .appearance-page{max-width:1060px!important;min-width:0}.page-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;margin-bottom:18px}.eyebrow,.section-kicker{margin:0;color:var(--muted);font:600 .62rem/1.4 var(--font-mono);letter-spacing:.15em}.page-heading h1{margin:7px 0 0;font-size:2rem;letter-spacing:-.035em}.lead{max-width:690px;margin:9px 0 0;color:var(--muted);font-size:.9rem;line-height:1.65}.heading-actions{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.outline-action,.secondary-action{display:inline-flex;align-items:center;gap:8px;min-height:42px;padding:8px 12px;border:1px solid var(--line);border-radius:7px;color:var(--focus);font-size:.78rem;text-decoration:none;white-space:nowrap}.secondary-action{border-color:transparent;background:var(--soft);color:var(--text)}.outline-action:hover,.secondary-action:hover{border-color:var(--focus);color:var(--focus)}.scope-line{display:flex;align-items:center;gap:8px;margin:0 0 26px;padding:11px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);color:var(--muted);font-size:.75rem}.scope-line strong{color:var(--text);font-weight:700}.scope-dot{width:7px;height:7px;flex:0 0 auto;border-radius:50%;background:var(--primary)}.notice{margin:0 0 18px;padding:11px 13px;border:1px solid var(--line);background:var(--surface);font-size:.82rem}.notice.error{color:var(--error)}.notice.success{color:var(--success)}form{max-width:980px}.setting-section{display:grid;grid-template-columns:minmax(170px,.58fr) minmax(0,1.42fr);gap:38px;padding:25px 0;border-top:1px solid var(--line)}.setting-section:last-of-type{border-bottom:1px solid var(--line)}.section-intro h2{margin:6px 0 5px;font-size:1.05rem;letter-spacing:-.02em}.section-intro>p:last-child{max-width:230px;margin:0;color:var(--muted);font-size:.75rem;line-height:1.6}.section-fields{min-width:0;display:grid;gap:11px}.palette-fields{grid-template-columns:1fr 1.4fr;align-items:end}.setting-section label{margin:0;color:var(--muted);font-size:.74rem}.setting-section label input,.setting-section label select{margin-top:4px;font-size:.82rem}.setting-section input[type=range]{height:20px;min-height:20px;padding:0;border:0;border-radius:99px;accent-color:var(--primary)}.hue-output{float:right;color:var(--primary);font:500 .72rem/1.3 var(--font-mono)}.reading-fields{grid-template-columns:1fr 1fr;align-items:end}.check{display:flex!important;align-items:center;gap:8px;min-height:44px!important;color:var(--text)!important}.check input{width:auto;margin:0}.form-footer{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:20px 0 8px}.form-footer p{margin:0;color:var(--muted);font-size:.74rem}.form-footer button{min-height:42px;white-space:nowrap}.primary{background:var(--primary);border-color:transparent;color:var(--on-primary);font-weight:700}.primary:hover{background:var(--focus)}@media(max-width:800px){.page-heading{display:block}.heading-actions{margin-top:16px}.setting-section{grid-template-columns:1fr;gap:14px;padding:21px 0}.section-intro>p:last-child{max-width:600px}.palette-fields,.reading-fields{grid-template-columns:1fr}.form-footer{display:grid;justify-items:start;gap:12px}.form-footer button{width:100%}}@media(max-width:500px){.scope-line{align-items:flex-start;flex-wrap:wrap}.scope-line span:last-child{width:100%;padding-left:15px}.page-heading h1{font-size:1.75rem}.heading-actions{display:grid;grid-template-columns:1fr 1fr}.heading-actions a{justify-content:center}.setting-section{padding:19px 0}}
</style>
