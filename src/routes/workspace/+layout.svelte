<script lang="ts">
 import {onMount} from 'svelte';
 import {page} from '$app/state';
 import type {Snippet} from 'svelte';
 import '$lib/components/ui/tokens.css';
 import {themeBootstrap} from '$lib/components/ui/theme-bootstrap';

 let {children}:{children:Snippet}=$props();
 let ready=$state(false);
 let drawer:HTMLDialogElement;
 let opener:HTMLButtonElement;
 let theme=$state('system');
 let hue=$state(275);
 let fontSize=$state('normal');
 let colorOpen=$state(false);

 const themeOptions=[{value:'system',label:'跟随系统'},{value:'light',label:'浅色'},{value:'dark',label:'深色'}];
 const fontOptions=[{value:'small',label:'小号'},{value:'normal',label:'标准'},{value:'large',label:'大号'}];
 const themeIndex=$derived(Math.max(0,themeOptions.findIndex(item=>item.value===theme)));
 const fontIndex=$derived(Math.max(0,fontOptions.findIndex(item=>item.value===fontSize)));
 const themeHint=$derived('当前：'+themeOptions[themeIndex].label+'；点击切换为'+themeOptions[(themeIndex+1)%themeOptions.length].label);
 const fontHint=$derived('字号：'+fontOptions[fontIndex].label+'；点击切换为'+fontOptions[(fontIndex+1)%fontOptions.length].label);

 const groups=[
  {label:'写作',items:[['/workspace','概览'],['/workspace/content','内容'],['/workspace/schedules','排期']]},
  {label:'资料',items:[['/workspace/media','媒体'],['/workspace/tags','标签'],['/workspace/series','系列']]},
  {label:'站点',items:[['/workspace/settings','站点设置'],['/workspace/appearance','公开外观'],['/workspace/services','服务入口']]},
  {label:'系统',items:[['/workspace/security','账号安全'],['/workspace/operations','运行记录'],['/workspace/import-export','导入与导出']]}
 ] satisfies {label:string;items:[string,string][]}[];

 function setTheme(value:string){theme=value;document.documentElement.dataset.theme=value;try{localStorage.setItem('theme',value);}catch{/* optional */}}
 function cycleTheme(){setTheme(themeOptions[(themeIndex+1)%themeOptions.length].value);}
 function setFontSize(value:string){fontSize=value;document.documentElement.dataset.fontSize=value;try{localStorage.setItem('font-size',value);localStorage.setItem('font-scale-version','2');}catch{/* optional */}}
 function cycleFont(){setFontSize(fontOptions[(fontIndex+1)%fontOptions.length].value);}
 function setHue(value:number){hue=value;document.documentElement.style.setProperty('--palette-hue',String(value));try{localStorage.setItem('color-hue',String(value));}catch{/* optional */}}
 onMount(()=>{ready=true;try{const savedTheme=localStorage.getItem('theme');if(savedTheme&&themeOptions.some(item=>item.value===savedTheme))theme=savedTheme;const savedHue=localStorage.getItem('color-hue');if(savedHue&&Number.isFinite(Number(savedHue)))hue=Number(savedHue);const savedFont=localStorage.getItem('font-size');if(savedFont&&fontOptions.some(item=>item.value===savedFont))fontSize=savedFont;}catch{/* optional */}});
 function isActive(href:string){return href==='/workspace'?page.url.pathname===href:page.url.pathname===href||page.url.pathname.startsWith(`${href}/`);}
 function close(){if(drawer?.open)drawer.close();opener?.focus();}
</script>

<svelte:head><meta name="color-scheme" content="light dark" />{@html themeBootstrap}</svelte:head>

<div class="workspace-shell">
<div class="workspace-atmosphere" aria-hidden="true"></div>
<a class="skip" href="#workspace-main">跳到工作台内容</a>

<header class="mobile-header">
 <div class="brand-mark" aria-hidden="true">P</div>
 <div class="mobile-title"><span>WORKSPACE</span><strong>个人综合站</strong></div>
 <button class="menu-button" disabled={!ready} bind:this={opener} onclick={()=>drawer.showModal()} aria-label="打开工作台导航">菜单</button>
</header>

{#snippet navigation()}
 <nav aria-label="工作台导航">
  {#each groups as group}
   <div class="nav-group">
    <p class="nav-label">{group.label}</p>
    {#each group.items as [href,label]}
     <a class="nav-link" class:active={isActive(href)} {href} aria-current={isActive(href)?'page':undefined} onclick={()=>drawer?.open&&close()}>
      <span class="nav-mark" aria-hidden="true"></span><span>{label}</span>
     </a>
    {/each}
   </div>
  {/each}
 </nav>
{/snippet}

<aside class="sidebar">
 <div class="sidebar-top">
  <a class="brand" href="/workspace">
   <span class="brand-mark" aria-hidden="true">P</span>
   <span><small>WORKSPACE</small><strong>个人综合站</strong></span>
  </a>
  <a class="create-link" href="/workspace/content"><span aria-hidden="true">＋</span> 新建内容</a>
 </div>
 {@render navigation()}
 <div class="sidebar-footer">
  <small class="workspace-note">编辑与发布 · 私人空间</small>
  <a class="public-link" href="/" target="_blank" rel="noopener noreferrer"><span>查看公开站</span><span aria-hidden="true">↗</span></a>
  <form action="/logout" method="post"><button class="logout">退出登录</button></form>
 </div>
</aside>

<dialog class="nav-drawer" bind:this={drawer} onclose={()=>opener?.focus()} onclick={event=>{if((event.target as HTMLElement).closest('a'))close();}}>
 <div class="drawer-head"><strong>个人综合站</strong><button onclick={close} aria-label="关闭工作台导航">关闭</button></div>
 {@render navigation()}
 <div class="drawer-footer"><small class="workspace-note">编辑与发布 · 私人空间</small><a href="/" target="_blank" rel="noopener noreferrer">查看公开站 ↗</a><form action="/logout" method="post"><button>退出登录</button></form></div>
</dialog>

<div class="workspace" id="workspace-main">
 <div class="command-bar"><span><strong>工作台</strong><span aria-hidden="true">/</span> {groups.flatMap(group=>group.items).find(([href])=>isActive(href))?.[1]??'内容编辑'}</span><div class="command-actions"><div class="workspace-preferences" aria-label="工作台外观设置"><button class="workspace-control" type="button" aria-label={fontHint} title={fontHint} onclick={cycleFont}>字号：{fontOptions[fontIndex].label}</button><button class="workspace-control" type="button" aria-label={themeHint} title={themeHint} onclick={cycleTheme}>当前：{themeOptions[themeIndex].label}</button><div class="workspace-color"><button class="workspace-control" type="button" aria-expanded={colorOpen} aria-controls="workspace-color-picker" onclick={()=>colorOpen=!colorOpen}>主题颜色</button>{#if colorOpen}<div id="workspace-color-picker" class="workspace-color-popover" role="dialog" aria-label="主题颜色"><div><label for="workspace-hue">主题颜色</label><output>{hue}°</output></div><input id="workspace-hue" type="range" min="0" max="360" step="1" value={hue} aria-label="主题色相" oninput={event=>setHue(Number(event.currentTarget.value))}/></div>{/if}</div></div><span class="private-badge"><i aria-hidden="true"></i> 私人空间</span></div></div>
 {@render children()}
</div>
</div>

<style>
 .workspace-shell{position:relative;isolation:isolate;min-height:100dvh;overflow:hidden;background:var(--canvas);font-family:var(--font-display)}
 .workspace-atmosphere{position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden;background:radial-gradient(ellipse at 15% 18%,color-mix(in srgb,var(--primary) 22%,transparent),transparent 32%),radial-gradient(ellipse at 90% 72%,color-mix(in srgb,var(--soft-strong) 62%,transparent),transparent 36%),radial-gradient(circle at 62% 12%,color-mix(in srgb,var(--warning) 12%,transparent),transparent 24%),var(--canvas)}
 .workspace-atmosphere::before{content:'';position:absolute;inset:-7%;background:linear-gradient(115deg,color-mix(in srgb,var(--canvas) 44%,transparent),color-mix(in srgb,var(--canvas) 12%,transparent)),url('/images/makeine-img_visual09.jpg') center 30%/cover;opacity:.32;filter:saturate(1.18) contrast(.96) blur(.4px);mix-blend-mode:multiply;mask-image:linear-gradient(120deg,transparent 0%,black 14%,black 84%,transparent 100%)}
 .workspace-atmosphere::after{content:'';position:absolute;inset:0;opacity:.42;background-image:radial-gradient(circle at 18% 24%,color-mix(in srgb,var(--surface-raised) 40%,transparent) 0 1px,transparent 1.5px),linear-gradient(120deg,transparent 0 17%,color-mix(in srgb,var(--primary) 11%,transparent) 17.1% 17.25%,transparent 17.4% 100%),linear-gradient(color-mix(in srgb,var(--primary) 9%,transparent) 1px,transparent 1px),linear-gradient(90deg,color-mix(in srgb,var(--primary) 7%,transparent) 1px,transparent 1px);background-size:26px 26px,100% 100%,34px 34px,34px 34px;mask-image:linear-gradient(135deg,black 0 58%,transparent 92%)}
 .command-bar{display:flex;justify-content:space-between;align-items:center;gap:16px;min-height:64px;margin-bottom:34px;border-bottom:1px solid var(--line);color:var(--muted);font-size:.72rem}.command-bar>span:first-child span{margin-inline:10px;color:var(--border)}.command-bar strong{color:var(--text);font-weight:700}.command-actions{display:flex;align-items:center;gap:12px}.private-badge{display:flex;align-items:center;gap:7px;white-space:nowrap;font-size:.68rem}.private-badge i{width:6px;height:6px;border-radius:50%;background:var(--success)}
 .workspace-preferences{display:flex;align-items:center;gap:4px}.workspace-control{min-height:34px;padding:6px 9px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--muted);font-size:.68rem;white-space:nowrap}.workspace-control:hover,.workspace-control[aria-expanded=true]{background:var(--soft);border-color:var(--line);color:var(--text)}.workspace-color{position:relative}.workspace-color-popover{position:absolute;right:0;top:calc(100% + 8px);z-index:5;width:220px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--surface-raised);box-shadow:var(--shadow-md);color:var(--text)}.workspace-color-popover>div{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:9px}.workspace-color-popover label{margin:0;font-size:.72rem}.workspace-color-popover output{color:var(--muted);font-size:.68rem}.workspace-color-popover input{width:100%;height:14px;min-height:14px;padding:0;border:0;border-radius:999px;appearance:none;background:linear-gradient(90deg,#ef6b7d,#edbd55,#8bcf7b,#59c8ca,#719ef0,#b47de5,#ef6b7d)}.workspace-color-popover input::-webkit-slider-thumb{appearance:none;width:18px;height:18px;border-radius:50%;background:var(--surface-raised);border:3px solid var(--primary)}
 .sidebar{position:fixed;inset:0 auto 0 0;z-index:20;display:flex;flex-direction:column;width:224px;padding:22px 12px 16px;background:color-mix(in srgb,var(--surface) 94%,transparent);border-right:1px solid var(--workspace-line);overflow:auto}
 .sidebar-top{display:grid;gap:16px;margin-bottom:24px}
 .brand{display:flex;align-items:center;gap:12px;color:var(--text);text-decoration:none;padding:2px 8px}
 .brand-mark{display:grid;place-items:center;flex:0 0 auto;width:38px;height:38px;border-radius:var(--radius-sm);background:var(--workspace-text);color:var(--on-primary);font:600 1rem/1 var(--font-accent);letter-spacing:-.04em}
 .brand small,.mobile-title span{display:block;color:var(--workspace-muted);font:600 .62rem/1.2 var(--font-mono);letter-spacing:.14em}
 .brand strong{display:block;margin-top:3px;font-size:.96rem;line-height:1.2}
 .create-link{display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:10px 14px;border:1px solid var(--primary);border-radius:var(--radius-sm);background:var(--primary);color:var(--on-primary);font-weight:700;text-decoration:none}
 .create-link:hover{background:var(--focus);color:var(--on-primary)}
 .create-link span{font-size:1.3rem;line-height:1}
 nav{display:grid;gap:16px}
 .nav-group{display:grid;gap:4px}
 .nav-label{margin:0 10px 5px;color:var(--muted);font:700 .68rem/1.2 var(--font-mono);letter-spacing:.16em;text-transform:uppercase}
 .nav-link{display:flex;align-items:center;gap:10px;min-height:40px;padding:8px 12px;border-radius:7px;color:var(--muted);text-decoration:none;font-weight:700;font-size:.88rem;transition:background .18s ease,color .18s ease}
 .nav-link:hover{background:var(--soft);color:var(--text)}
 .nav-link.active{background:var(--soft);color:var(--text);box-shadow:inset 3px 0 0 var(--workspace-accent)}
 .nav-mark{width:7px;height:7px;border:1px solid currentColor;border-radius:50%;opacity:.65}
 .nav-link.active .nav-mark{background:var(--workspace-accent);border-color:var(--workspace-accent);opacity:1}
 .sidebar-footer{display:grid;gap:8px;margin-top:auto;padding-top:22px;border-top:1px solid var(--line)}.workspace-note{padding:0 12px;color:var(--muted);font-size:.7rem;letter-spacing:.02em}
 .public-link{display:flex;align-items:center;justify-content:space-between;min-height:42px;padding:9px 12px;color:var(--muted);text-decoration:none;font-size:.9rem}
 .public-link:hover{color:var(--focus)}
 .logout{width:100%;border-color:transparent;background:transparent;color:var(--muted);text-align:left;font-size:.9rem}
 .logout:hover{background:color-mix(in srgb,var(--error) 9%,transparent);color:var(--error)}
 .workspace{position:relative;z-index:1;min-height:100dvh;margin-left:236px;padding:0 clamp(24px,4vw,56px) 64px;background:transparent}
 .workspace :global(main){max-width:1220px;margin:0 auto}
 .workspace :global(main h1){font-size:clamp(1.55rem,2.8vw,2.15rem)!important;line-height:1.25}
 .workspace :global(main h2){font-size:1.08rem!important;line-height:1.35}
 .workspace :global(main h3){font-size:1rem!important;line-height:1.4}
 .workspace :global(main p),.workspace :global(main li),.workspace :global(main label),.workspace :global(main input),.workspace :global(main select),.workspace :global(main textarea),.workspace :global(main button){font-size:.82rem}
 .workspace :global(main small){font-size:.7rem}
 .workspace :global(main){font-size:.86rem}
 .mobile-header{display:none}
 .skip{position:absolute;left:16px;top:12px;z-index:50;transform:translateY(-200%);padding:12px 16px;border-radius:10px;background:var(--surface);color:var(--text);box-shadow:var(--shadow-md)}
 .skip:focus{transform:none}
 .nav-drawer{inset:0 auto 0 0;margin:0;width:min(340px,92vw);height:100dvh;max-height:none;padding:24px;border:0;background:var(--surface);color:var(--text);box-shadow:var(--shadow-md)}
 .nav-drawer::backdrop{background:rgba(20,15,30,.52)}
 .drawer-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:28px}
 .drawer-head strong{font-size:1.1rem}
 .drawer-head button{min-height:40px;background:transparent}
 .drawer-footer{display:grid;gap:10px;margin-top:28px;padding-top:20px;border-top:1px solid var(--line)}
 .drawer-footer a{display:flex;align-items:center;min-height:44px;padding:8px 12px}
 .drawer-footer button{width:100%;text-align:left;background:transparent}
 @media(max-width:899px){
  .sidebar{display:none}
   .mobile-header{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:12px;padding:12px 18px;background:color-mix(in srgb,var(--surface) 94%,transparent);border-bottom:1px solid var(--line)}
  .mobile-header .brand-mark{width:34px;height:34px;border-radius:8px}
  .mobile-title{display:grid;gap:2px;margin-right:auto}
  .mobile-title strong{font-size:.98rem}
  .menu-button{min-height:42px;padding-inline:14px;background:var(--soft);border-color:var(--soft-strong);font-weight:700}
   .workspace{margin-left:0;padding:0 24px 56px}.command-actions{gap:5px}.workspace-preferences{gap:2px}.workspace-control{padding-inline:6px;font-size:.64rem}.private-badge{display:none}
 }
 @media(max-width:600px){.workspace{padding:0 16px 48px}.nav-drawer{padding:20px}.mobile-header{padding-inline:14px}}
 @media(prefers-reduced-motion:reduce){.nav-link{transition:none}.nav-link:hover{transform:none}}
</style>
