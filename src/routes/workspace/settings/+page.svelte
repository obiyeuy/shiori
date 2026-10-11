<script lang="ts">
 let {data,form}=$props();
 let input=$derived(form?.input??data.input);
</script>

<svelte:head><title>站点设置 · 站长工作台</title></svelte:head>

<main class="settings-page">
 <header class="page-heading">
  <div>
   <p class="eyebrow">SITE / SETTINGS</p>
   <h1>站点设置</h1>
   <p class="lead">管理网站真正共享的内容、首页编排和外部连接。工作台界面保持固定，不读取公开站外观。</p>
  </div>
  <div class="heading-actions">
   <a class="secondary-action" href="/workspace/appearance">公开外观 <span aria-hidden="true">→</span></a>
   <a class="outline-action" href="/" target="_blank" rel="noopener noreferrer">预览公开站 <span aria-hidden="true">↗</span></a>
  </div>
 </header>

 <div class="scope-line"><span class="scope-dot" aria-hidden="true"></span><strong>当前范围：站点内容与连接</strong><span>保存后对公开站生效</span></div>

 {#if form?.error}<p class="notice error" role="alert">{form.error}</p>{/if}
 {#if form?.success}<p class="notice success" role="status">{form.success}</p>{/if}

 <form method="post">
  <section class="setting-section" aria-labelledby="identity-title">
   <div class="section-intro"><p class="section-kicker">01 / IDENTITY</p><h2 id="identity-title">站点身份</h2><p>所有公开页面共用的名称和简介。</p></div>
   <div class="section-fields identity-fields">
    <label>站点名称<input name="siteName" value={input.siteName} maxlength="100" required/></label>
    <label>首页介绍<textarea name="intro" maxlength="1000">{input.intro}</textarea></label>
   </div>
  </section>

  <section class="setting-section" aria-labelledby="home-title">
   <div class="section-intro"><p class="section-kicker">02 / HOME</p><h2 id="home-title">首页编排</h2><p>选择首页展示的精选阅读和作品，留空即可隐藏。</p></div>
   <div class="section-fields ordered-fields">
    <div class="ordered-column"><p class="field-title">精选阅读</p>{#each [0,1,2] as index}<label><span>第 {index+1} 项</span><select name="featured" value={input.featured[index]??''}><option value="">不展示</option>{#each data.content.filter(item=>item.type!=='project') as item}<option value={item.id}>{item.title}</option>{/each}</select></label>{/each}</div>
    <div class="ordered-column"><p class="field-title">首页作品</p>{#each [0,1,2] as index}<label><span>第 {index+1} 项</span><select name="project" value={input.projects[index]??''}><option value="">不展示</option>{#each data.content.filter(item=>item.type==='project') as item}<option value={item.id}>{item.title}</option>{/each}</select></label>{/each}</div>
   </div>
  </section>

  <section class="setting-section" aria-labelledby="banner-title">
   <div class="section-intro"><p class="section-kicker">03 / MEDIA</p><h2 id="banner-title">首页 Banner</h2><p>填写已上传的媒体键；公开展示前请确认图片授权。</p></div>
   <div class="section-fields media-fields">
    <label>桌面图媒体键<input name="desktop" value={input.banner.desktop??''}/></label>
    <label>手机图媒体键<span class="optional">可选</span><input name="mobile" value={input.banner.mobile??''}/></label>
    <label>水平焦点（0–100）<input name="x" type="number" min="0" max="100" value={input.banner.x}/></label>
    <label>垂直焦点（0–100）<input name="y" type="number" min="0" max="100" value={input.banner.y}/></label>
    <label>作者署名<span class="optional">可选</span><input name="credit" value={input.banner.credit} maxlength="200"/></label>
    <label>来源链接<span class="optional">可选</span><input name="source" type="url" value={input.banner.source}/></label>
    {#if input.banner.desktop}<img class="preview" src={`/media/private/${input.banner.desktop}?variant=display`} alt="当前首页 Banner 预览"/>{/if}
    <label class="check"><input type="checkbox" name="grantBanner" value="yes" checked={input.grantBanner}/><span>确认所选 Banner 展示图可以被公开访问</span></label>
   </div>
  </section>

  <section class="setting-section" aria-labelledby="comments-title">
   <div class="section-intro"><p class="section-kicker">04 / COMMENTS</p><h2 id="comments-title">评论连接</h2><p>评论内容存储在 GitHub Discussions；本站只保存连接配置。</p></div>
   <div class="section-fields comments-fields">
    <label class="check"><input type="checkbox" name="enabled" value="yes" checked={input.giscus.enabled}/><span>启用公开站评论</span></label>
    <label>GitHub 仓库（owner/repo）<input name="repo" value={input.giscus.repo??''}/></label>
    <label>仓库 ID<input name="repoId" value={input.giscus.repoId??''}/></label>
    <label>Discussion 分类 ID<input name="categoryId" value={input.giscus.categoryId??''}/></label>
    <p class="helper">仅配置既有仓库；本站不会创建仓库、OAuth 应用或 Discussion。</p>
   </div>
  </section>

  <footer class="form-footer"><p>保存站点设置需要最近 10 分钟内重新认证。<a href="/workspace/security">前往账号安全</a></p><button class="primary" type="submit">保存站点设置</button></footer>
 </form>
</main>

<style>
 .settings-page{max-width:1060px!important;min-width:0}.page-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;margin-bottom:18px}.eyebrow,.section-kicker{margin:0;color:var(--muted);font:600 .62rem/1.4 var(--font-mono);letter-spacing:.15em}.page-heading h1{margin:7px 0 0;font-size:2rem;letter-spacing:-.035em}.lead{max-width:690px;margin:9px 0 0;color:var(--muted);font-size:.9rem;line-height:1.65}.heading-actions{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.outline-action,.secondary-action{display:inline-flex;align-items:center;gap:8px;min-height:42px;padding:8px 12px;border:1px solid var(--line);border-radius:7px;color:var(--focus);font-size:.78rem;text-decoration:none;white-space:nowrap}.secondary-action{border-color:transparent;background:var(--soft);color:var(--text)}.outline-action:hover,.secondary-action:hover{border-color:var(--focus);color:var(--focus)}.scope-line{display:flex;align-items:center;gap:8px;margin:0 0 26px;padding:11px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);color:var(--muted);font-size:.75rem}.scope-line strong{color:var(--text);font-weight:700}.scope-dot{width:7px;height:7px;flex:0 0 auto;border-radius:50%;background:var(--workspace-text)}.notice{margin:0 0 18px;padding:11px 13px;border:1px solid var(--line);background:var(--surface);font-size:.82rem}.notice.error{color:var(--error)}.notice.success{color:var(--success)}form{max-width:980px}.setting-section{display:grid;grid-template-columns:minmax(170px,.58fr) minmax(0,1.42fr);gap:38px;padding:25px 0;border-top:1px solid var(--line)}.setting-section:last-of-type{border-bottom:1px solid var(--line)}.section-intro h2{margin:6px 0 5px;font-size:1.05rem;letter-spacing:-.02em}.section-intro>p:last-child{max-width:230px;margin:0;color:var(--muted);font-size:.75rem;line-height:1.6}.section-fields{min-width:0;display:grid;gap:11px}.identity-fields{grid-template-columns:1fr 1.6fr}.ordered-fields{grid-template-columns:1fr 1fr;gap:24px}.ordered-column{min-width:0}.field-title{margin:0 0 5px;color:var(--text);font-size:.78rem;font-weight:700}.setting-section label{margin:0;color:var(--muted);font-size:.74rem}.setting-section label input,.setting-section label select,.setting-section label textarea{margin-top:4px;font-size:.82rem}.setting-section textarea{min-height:76px}.ordered-column label+label{margin-top:8px}.ordered-column label span:first-child{display:block}.media-fields{grid-template-columns:1fr 1fr}.media-fields .preview{grid-column:1/-1;display:block;max-width:min(100%,720px);max-height:220px;margin:4px 0 2px;border:1px solid var(--line);border-radius:7px;object-fit:cover}.optional{margin-left:5px;color:var(--muted);font-size:.68rem;font-weight:400}.check{display:flex!important;align-items:center;gap:8px;min-height:40px!important;color:var(--text)!important}.check input{width:auto;margin:0}.comments-fields{grid-template-columns:1.3fr 1fr 1fr;align-items:start}.comments-fields .check{grid-column:1/-1}.helper{grid-column:1/-1;margin:0;color:var(--muted);font-size:.72rem;line-height:1.6}.form-footer{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:20px 0 8px}.form-footer p{margin:0;color:var(--muted);font-size:.74rem}.form-footer button{min-height:42px;white-space:nowrap}.primary{background:var(--primary);border-color:transparent;color:var(--on-primary);font-weight:700}.primary:hover{background:var(--focus)}@media(max-width:800px){.page-heading{display:block}.heading-actions{margin-top:16px}.setting-section{grid-template-columns:1fr;gap:14px;padding:21px 0}.section-intro>p:last-child{max-width:600px}.identity-fields,.ordered-fields,.media-fields,.comments-fields{grid-template-columns:1fr}.form-footer{display:grid;justify-items:start;gap:12px}.form-footer button{width:100%}}@media(max-width:500px){.scope-line{align-items:flex-start;flex-wrap:wrap}.scope-line span:last-child{width:100%;padding-left:15px}.page-heading h1{font-size:1.75rem}.heading-actions{display:grid;grid-template-columns:1fr 1fr}.heading-actions a{justify-content:center}.setting-section{padding:19px 0}}
</style>
