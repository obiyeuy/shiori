<script lang="ts">
  import Field from '$lib/components/ui/Field.svelte';
  import Section from '$lib/components/workspace/Section.svelte';
  import Notice from '$lib/components/ui/Notice.svelte';
  import PageHeading from '$lib/components/workspace/PageHeading.svelte';
  import Select from '$lib/components/ui/Select.svelte';
  import { untrack } from 'svelte';
  import {
    BUILTIN_THEME_PACKS,
    WORKSPACE_BACKDROP_OPTIONS,
    WORKSPACE_BACKDROP_STORAGE_KEY,
    WORKSPACE_THEME_STORAGE_KEY,
    mergeThemePacks,
    optimizedImage,
    type ThemeImageSlots,
    type ThemePack,
    type ThemeStudioConfig
  } from '$lib/theme/packs';

  let { data, form } = $props();
  let theme = $derived(form?.theme ?? data.theme);
  let hue = $state(untrack(() => data.theme.hue));
  $effect(() => {
    hue = theme.hue;
  });

  const presetHues: Record<string, number> = { purple: 262, blue: 222, pink: 350, yellow: 38, graphite: 255 };

  const builtinGallery = [
    { name: '夏末海边（败犬 03）', url: '/images/makeine-img_visual03.jpg' },
    { name: '午后晴空（败犬 04）', url: '/images/makeine-img_visual04.jpg' },
    { name: '盛夏微风（败犬 05）', url: '/images/makeine-img_visual05.jpg' },
    { name: '放学主视觉（败犬 06）', url: '/images/makeine-kv_visual06.jpg' },
    { name: '光影走廊（败犬 07）', url: '/images/makeine-img_visual07.jpg' },
    { name: '黄昏图书馆（败犬 08）', url: '/images/makeine-img_visual08.jpg' },
    { name: '窗畔微光（败犬 09）', url: '/images/makeine-img_visual09.jpg' },
    { name: '八奈见杏菜头像', url: '/images/makeine-anna.png' },
    { name: '千寻之夜', url: '/images/chihiro-night.webp' },
    { name: '千寻列车', url: '/images/chihiro-journey.webp' },
    { name: '千寻告别', url: '/images/chihiro-farewell.webp' }
  ];

  type ImageSlotKey = 'workspaceBg' | 'loginHero' | 'heroBanner' | 'avatar' | 'profileCard';
  const slotDefs: { key: ImageSlotKey; label: string; hint: string }[] = [
    { key: 'workspaceBg', label: '后台工作台背景', hint: '全屏柔化氛围底图，配合毛玻璃卡片展示' },
    { key: 'loginHero', label: '登录页主视觉', hint: '站长登录页全屏背景插画' },
    { key: 'heroBanner', label: '公开站顶部 Banner', hint: '公开站首屏场景图' },
    { key: 'avatar', label: '站点头像', hint: '侧边栏、登录页与顶栏头像' },
    { key: 'profileCard', label: '个人空间配图', hint: '公开站左侧个人资料卡插画' }
  ];

  let studioConfig = $state<ThemeStudioConfig>(
    untrack(() => ({
      activePublicThemeId: data.studio.config.activePublicThemeId,
      activeWorkspaceThemeId: data.studio.config.activeWorkspaceThemeId,
      workspaceBackdrop: data.studio.config.workspaceBackdrop,
      allowVisitorSwitch: data.studio.config.allowVisitorSwitch,
      customPacks: structuredClone(data.studio.config.customPacks)
    }))
  );

  const allPacks = $derived(mergeThemePacks(studioConfig.customPacks));
  let editingPackId = $state<string>(untrack(() => data.studio.activeWorkspacePack.id));
  let pickerSlot = $state<ImageSlotKey | null>(null);
  let pickerTab = $state<'builtin' | 'library'>('builtin');
  let uploadingSlot = $state<ImageSlotKey | null>(null);
  let uploadNotice = $state('');
  let uploadError = $state('');
  let pickerDialog: HTMLDialogElement | undefined = $state();

  const editingPack = $derived(allPacks.find((p) => p.id === editingPackId) ?? allPacks[0]);

  function ensureEditablePack(id: string): ThemePack {
    const existing = studioConfig.customPacks.find((p) => p.id === id);
    if (existing) return existing;
    const base = allPacks.find((p) => p.id === id) ?? BUILTIN_THEME_PACKS[0];
    const cloned: ThemePack = structuredClone(base);
    studioConfig.customPacks = [...studioConfig.customPacks, cloned];
    return cloned;
  }

  function updatePackField<K extends keyof ThemePack>(key: K, value: ThemePack[K]) {
    const target = ensureEditablePack(editingPack.id);
    target[key] = value;
    studioConfig.customPacks = [...studioConfig.customPacks];
  }

  function updatePackImage<K extends keyof ThemeImageSlots>(key: K, value: ThemeImageSlots[K]) {
    const target = ensureEditablePack(editingPack.id);
    target.images = { ...target.images, [key]: value };
    studioConfig.customPacks = [...studioConfig.customPacks];
  }

  function createCustomPack() {
    const base = editingPack;
    const id = `custom-${Date.now().toString(36)}`;
    const next: ThemePack = {
      ...structuredClone(base),
      id,
      name: `${base.name} · 副本`,
      builtin: false
    };
    studioConfig.customPacks = [...studioConfig.customPacks, next];
    editingPackId = id;
    uploadNotice = '已新建自定义主题，可以自由替换图片与配色后保存。';
  }

  function deleteCustomPack(id: string) {
    const isBuiltin = BUILTIN_THEME_PACKS.some((p) => p.id === id);
    studioConfig.customPacks = studioConfig.customPacks.filter((p) => p.id !== id);
    if (!isBuiltin) {
      if (studioConfig.activeWorkspaceThemeId === id) studioConfig.activeWorkspaceThemeId = BUILTIN_THEME_PACKS[0].id;
      if (studioConfig.activePublicThemeId === id) studioConfig.activePublicThemeId = BUILTIN_THEME_PACKS[0].id;
      if (editingPackId === id) editingPackId = BUILTIN_THEME_PACKS[0].id;
      uploadNotice = '已移除该自定义主题（点击底部保存按钮生效）。';
    } else {
      uploadNotice = '已恢复该内置主题的默认配置（点击底部保存按钮生效）。';
    }
  }

  function applyWorkspacePreview(pack: ThemePack) {
    studioConfig.activeWorkspaceThemeId = pack.id;
    document.documentElement.dataset.color = pack.accent;
    document.documentElement.style.setProperty('--palette-hue', String(pack.hue));
    try {
      localStorage.setItem(WORKSPACE_THEME_STORAGE_KEY, pack.id);
      localStorage.setItem('color-hue', String(pack.hue));
    } catch {
      /* optional */
    }
  }

  function openPicker(slot: ImageSlotKey) {
    pickerSlot = slot;
    pickerDialog?.showModal();
  }

  function pickImage(url: string) {
    if (!pickerSlot) return;
    updatePackImage(pickerSlot, url);
    pickerDialog?.close();
    pickerSlot = null;
  }

  async function handleFileUpload(slot: ImageSlotKey, event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    uploadingSlot = slot;
    uploadError = '';
    uploadNotice = '';
    try {
      const response = await fetch('/workspace/uploads', {
        method: 'POST',
        headers: {
          'x-file-name': encodeURIComponent(file.name),
          'content-type': file.type || 'application/octet-stream'
        },
        body: file
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? '上传失败');
      const url =
        typeof result.remote_url === 'string' && result.remote_url.startsWith('https://')
          ? result.remote_url
          : `/media/private/${result.key}?variant=display`;
      updatePackImage(slot, url);
      uploadNotice = `已上传「${file.name}」并填入槽位，记得点击保存主题配置。`;
    } catch (err) {
      uploadError = err instanceof Error ? err.message : '图片上传失败，请检查图床配置';
    } finally {
      uploadingSlot = null;
    }
  }

  function isCustomized(id: string) {
    return studioConfig.customPacks.some((p) => p.id === id);
  }
</script>

<svelte:head><title>外观与主题 · 站长工作台</title></svelte:head>

<main class="appearance-page workspace-page workspace-settings">
  <PageHeading
    title="外观与主题工作室"
    eyebrow="THEME STUDIO / APPEARANCE"
    description="管理二次元主题包、自由替换前后台插画与配色，支持一键切换、图片直传、图库挑选与外部 HTTPS 链接。"
  >
    {#snippet actions()}
      <button class="secondary-action" type="button" onclick={createCustomPack}>＋ 新建自定义主题</button>
      <a class="outline-action" href="/workspace/settings/image-host">图床设置 →</a>
      <a class="outline-action" href="/" target="_blank" rel="noopener noreferrer">预览公开站 ↗</a>
    {/snippet}
  </PageHeading>

  <Notice error={form?.error || uploadError} success={form?.success || uploadNotice} />

  <form method="post" action="?/saveStudio" class="studio-form">
    <input type="hidden" name="studioConfig" value={JSON.stringify(studioConfig)} />

    <!-- 1. Theme Pack Gallery -->
    <section class="ws-card gallery-card">
      <div class="card-head">
        <div>
          <p class="eyebrow">01 / THEME PACKS</p>
          <h2>主题包一览</h2>
          <p class="card-desc">点选任意主题可立即编辑图片或设为工作台 / 公开站默认主题。</p>
        </div>
        <button class="primary" type="submit">保存主题配置</button>
      </div>

      <div class="theme-grid">
        {#each allPacks as pack}
          <article
            class="theme-card"
            class:is-editing={editingPack.id === pack.id}
            class:is-ws-active={studioConfig.activeWorkspaceThemeId === pack.id}
          >
            <button type="button" class="theme-cover-btn" onclick={() => (editingPackId = pack.id)}>
              <img src={optimizedImage(pack.images.workspaceBg, 160)} alt={pack.name} loading="lazy" />
              <div class="theme-badges">
                {#if studioConfig.activeWorkspaceThemeId === pack.id}
                  <span class="pill-badge is-ws">当前工作台</span>
                {/if}
                {#if studioConfig.activePublicThemeId === pack.id}
                  <span class="pill-badge is-pub">公开站默认</span>
                {/if}
                {#if !pack.builtin}
                  <span class="pill-badge is-custom">自定义</span>
                {:else if isCustomized(pack.id)}
                  <span class="pill-badge is-custom">已改图</span>
                {/if}
              </div>
            </button>

            <div class="theme-card-body">
              <div class="theme-card-title">
                <img class="mini-avatar" src={optimizedImage(pack.images.avatar, 28)} alt="" width="28" height="28" />
                <div>
                  <strong>{pack.name}</strong>
                  <small>{pack.tagline || '自定义二次元主题'}</small>
                </div>
              </div>

              <div class="theme-card-actions">
                <button
                  type="button"
                  class="mini-btn"
                  class:active={studioConfig.activeWorkspaceThemeId === pack.id}
                  onclick={() => applyWorkspacePreview(pack)}
                >
                  {studioConfig.activeWorkspaceThemeId === pack.id ? '✓ 工作台使用中' : '用于工作台'}
                </button>
                <button
                  type="button"
                  class="mini-btn"
                  class:active={studioConfig.activePublicThemeId === pack.id}
                  onclick={() => (studioConfig.activePublicThemeId = pack.id)}
                >
                  {studioConfig.activePublicThemeId === pack.id ? '✓ 公开站默认' : '设为公开默认'}
                </button>
                <button type="button" class="mini-btn ghost" onclick={() => (editingPackId = pack.id)}>编辑</button>
              </div>
            </div>
          </article>
        {/each}
      </div>
    </section>

    <!-- 2. Active Theme Editor -->
    <section class="ws-card editor-card">
      <div class="card-head">
        <div>
          <p class="eyebrow">02 / CUSTOMIZE IMAGES & PALETTE</p>
          <h2>编辑主题：{editingPack.name}</h2>
          <p class="card-desc">
            每个图片槽位均支持直接上传（走兰空图床）、从图库/内置素材挑选，或粘贴外部 HTTPS 图片链接。
          </p>
        </div>
        <div class="head-actions">
          {#if isCustomized(editingPack.id)}
            <button type="button" class="workspace-action danger" onclick={() => deleteCustomPack(editingPack.id)}>
              {editingPack.builtin ? '恢复预设默认' : '删除此自定义主题'}
            </button>
          {/if}
        </div>
      </div>

      <div class="pack-meta-grid">
        <Field label="主题名称">
          {#snippet children(control)}
            <input
              {...control}
              value={editingPack.name}
              maxlength="40"
              oninput={(e) => updatePackField('name', e.currentTarget.value)}
            />
          {/snippet}
        </Field>
        <Field label="主题简介">
          {#snippet children(control)}
            <input
              {...control}
              value={editingPack.tagline}
              maxlength="120"
              oninput={(e) => updatePackField('tagline', e.currentTarget.value)}
            />
          {/snippet}
        </Field>
        <Field label="强调色预设">
          {#snippet children(control)}
            <Select
              {...control}
              value={editingPack.accent}
              onchange={(e) => {
                const accent = e.currentTarget.value as ThemePack['accent'];
                updatePackField('accent', accent);
                updatePackField('hue', presetHues[accent] ?? 262);
              }}
            >
              <option value="purple">墨紫</option>
              <option value="blue">海蓝</option>
              <option value="pink">樱粉</option>
              <option value="yellow">琥珀</option>
              <option value="graphite">石墨</option>
            </Select>
          {/snippet}
        </Field>
        <label class="hue-field">
          <span>主题色相 <output>{editingPack.hue}°</output></span>
          <input
            type="range"
            min="0"
            max="360"
            step="1"
            value={editingPack.hue}
            oninput={(e) => updatePackField('hue', Number(e.currentTarget.value))}
          />
        </label>
      </div>

      <div class="slot-grid">
        {#each slotDefs as slot}
          <div class="ws-card-soft slot-card">
            <div class="slot-preview">
              <img src={editingPack.images[slot.key]} alt={slot.label} loading="lazy" />
            </div>
            <div class="slot-body">
              <div class="slot-header">
                <strong>{slot.label}</strong>
                <small>{slot.hint}</small>
              </div>
              <input
                type="text"
                value={editingPack.images[slot.key]}
                placeholder="/images/... 或 https://..."
                aria-label={`${slot.label}图片地址`}
                oninput={(e) => updatePackImage(slot.key, e.currentTarget.value)}
              />
              <div class="slot-tools">
                <label class="upload-pill">
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingSlot !== null}
                    onchange={(e) => handleFileUpload(slot.key, e)}
                  />
                  <span>{uploadingSlot === slot.key ? '上传中…' : '上传图片'}</span>
                </label>
                <button type="button" class="mini-btn" onclick={() => openPicker(slot.key)}>从图库挑选</button>
              </div>
            </div>
          </div>
        {/each}
      </div>
    </section>

    <!-- 3. Workspace Atmosphere & Visitor Controls -->
    <Section
      id="studio-behavior-title"
      title="工作台氛围与切换权限"
      description="配置后台默认的二次元背景浓度，以及公开站是否允许访客一键切换主题。"
      kicker="03 / EXPERIENCE"
      bodyClass="section-fields reading-fields"
    >
      <Field label="工作台默认背景氛围">
        {#snippet children(control)}
          <Select
            {...control}
            value={studioConfig.workspaceBackdrop}
            onchange={(e) => {
              const val = e.currentTarget.value as ThemeStudioConfig['workspaceBackdrop'];
              studioConfig.workspaceBackdrop = val;
              document.documentElement.dataset.workspaceBackdrop = val;
              try {
                localStorage.setItem(WORKSPACE_BACKDROP_STORAGE_KEY, val);
              } catch {
                /* optional */
              }
            }}
          >
            {#each WORKSPACE_BACKDROP_OPTIONS as opt}
              <option value={opt.value}>{opt.label} — {opt.description}</option>
            {/each}
          </Select>
        {/snippet}
      </Field>
      <label class="check">
        <input type="checkbox" bind:checked={studioConfig.allowVisitorSwitch} />
        <span>允许访客在公开站顶栏一键切换主题</span>
      </label>
    </Section>

    <footer class="form-footer">
      <p>主题包与自定义图片保存在站点配置中，刷新后自动生效。</p>
      <button class="primary" type="submit">保存主题与图片配置</button>
    </footer>
  </form>

  <!-- 4. Legacy Public Base Appearance (kept for compatibility) -->
  <form method="post" action="?/savePublic" class="legacy-form">
    <Section
      id="palette-title"
      title="公开站基础默认参数"
      description="兼容旧版公开站默认色相、明暗与场景背景开关（保存需 10 分钟内重新认证）。"
      kicker="04 / PUBLIC DEFAULTS"
      bodyClass="section-fields palette-fields"
    >
      <Field label="配色预设">
        {#snippet children(control)}
          <Select
            {...control}
            name="publicAccent"
            value={theme.accent}
            onchange={(event) => (hue = presetHues[event.currentTarget.value] ?? 262)}
          >
            <option value="purple">墨紫</option>
            <option value="blue">海蓝</option>
            <option value="pink">莓红</option>
            <option value="yellow">琥珀</option>
            <option value="graphite">石墨</option>
          </Select>
        {/snippet}
      </Field>
      <label class="hue-field">
        <span>自定义色相（0–360）<output>{hue}°</output></span>
        <input
          name="publicHue"
          type="range"
          min="0"
          max="360"
          step="1"
          bind:value={hue}
          aria-label="自定义色相（0–360）"
        />
      </label>
      <Field label="访客默认明暗">
        {#snippet children(control)}
          <Select {...control} name="publicMode" value={theme.mode}>
            <option value="system">跟随访客系统</option>
            <option value="light">浅色</option>
            <option value="dark">深色</option>
          </Select>
        {/snippet}
      </Field>
      <label class="check">
        <input type="checkbox" name="sceneBackground" value="yes" checked={theme.sceneBackground} />
        <span>显示首页场景背景</span>
      </label>
    </Section>

    <footer class="form-footer">
      <p>保存公开站基础参数需要最近 10 分钟内重新认证。<a href="/workspace/security">前往账号安全</a></p>
      <button type="submit">保存基础参数</button>
    </footer>
  </form>

  <!-- Image Picker Modal -->
  <dialog class="picker-dialog" bind:this={pickerDialog}>
    <div class="picker-head">
      <div>
        <strong>选择主题图片</strong>
        <p>可从内置二次元素材或站内图片库中直接点选</p>
      </div>
      <button type="button" onclick={() => pickerDialog?.close()}>关闭</button>
    </div>

    <div class="picker-tabs">
      <button type="button" class:active={pickerTab === 'builtin'} onclick={() => (pickerTab = 'builtin')}>
        内置二次元素材（{builtinGallery.length}）
      </button>
      <button type="button" class:active={pickerTab === 'library'} onclick={() => (pickerTab = 'library')}>
        站内图片库（{data.libraryMedia.length}）
      </button>
    </div>

    {#if pickerTab === 'builtin'}
      <div class="picker-grid">
        {#each builtinGallery as item}
          <button type="button" class="picker-item" onclick={() => pickImage(item.url)}>
            <img src={item.url} alt={item.name} loading="lazy" />
            <span>{item.name}</span>
          </button>
        {/each}
      </div>
    {:else if data.libraryMedia.length}
      <div class="picker-grid">
        {#each data.libraryMedia as item}
          <button type="button" class="picker-item" onclick={() => pickImage(item.url)}>
            <img src={item.previewUrl} alt={item.name} loading="lazy" />
            <span>{item.name}</span>
          </button>
        {/each}
      </div>
    {:else}
      <div class="workspace-empty">
        <strong>图片库还没有已就绪的图片</strong>
        <p>你可以直接在槽位点击「上传图片」，或前往图片库上传素材。</p>
      </div>
    {/if}
  </dialog>
</main>

<style>
  .appearance-page {
    max-width: 1120px !important;
    min-width: 0;
  }

  .studio-form,
  .legacy-form {
    max-width: none !important;
    display: grid;
    gap: 18px;
  }

  .legacy-form {
    margin-top: 24px;
  }

  .eyebrow {
    margin: 0 0 4px;
    color: var(--primary);
    font: 700 0.66rem/1.3 var(--font-mono);
    letter-spacing: 0.14em;
  }

  .card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 18px;
  }

  .card-head h2 {
    margin: 0 0 4px;
  }

  .card-desc {
    margin: 0;
    color: var(--muted);
    font-size: 0.86rem;
  }

  .theme-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    gap: 12px;
  }

  .theme-card {
    display: grid;
    border: 1.5px solid var(--glass-line);
    border-radius: 13px;
    background: var(--glass-bg-subtle);
    overflow: hidden;
    transition:
      border-color 0.16s ease,
      transform 0.16s ease,
      box-shadow 0.16s ease;
  }

  .theme-card:hover {
    border-color: color-mix(in srgb, var(--primary) 45%, var(--glass-line));
    transform: translateY(-2px);
    box-shadow: var(--shadow-sm);
  }

  .theme-card.is-editing {
    border-color: var(--primary);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 16%, transparent);
  }

  .theme-cover-btn {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: var(--soft);
    overflow: hidden;
  }

  .theme-cover-btn img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .theme-badges {
    position: absolute;
    left: 8px;
    top: 8px;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .pill-badge {
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 700;
    color: #fff;
    background: rgba(18, 17, 30, 0.72);
    backdrop-filter: blur(8px);
  }

  .pill-badge.is-ws {
    background: var(--primary);
  }

  .pill-badge.is-pub {
    background: var(--success);
  }

  .theme-card-body {
    padding: 12px 14px 14px;
    display: grid;
    gap: 12px;
  }

  .theme-card-title {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .mini-avatar {
    width: 30px;
    height: 30px;
    border-radius: 9px;
    object-fit: cover;
    flex-shrink: 0;
  }

  .theme-card-title strong {
    display: block;
    font-size: 0.92rem;
    line-height: 1.3;
  }

  .theme-card-title small {
    display: block;
    color: var(--muted);
    font-size: 0.74rem;
  }

  .theme-card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .mini-btn {
    min-height: 32px !important;
    padding: 4px 10px;
    border: 1px solid var(--glass-line);
    border-radius: 9px;
    background: var(--surface-raised);
    color: var(--text);
    font-size: 0.76rem !important;
    font-weight: 600;
  }

  .mini-btn:hover {
    border-color: var(--primary);
    color: var(--primary);
    background: var(--primary-soft);
  }

  .mini-btn.active {
    background: var(--primary-soft);
    border-color: color-mix(in srgb, var(--primary) 40%, transparent);
    color: var(--focus);
  }

  .mini-btn.ghost {
    background: transparent;
  }

  /* Pack Editor */
  .pack-meta-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px 18px;
    margin-bottom: 20px;
  }

  .hue-field {
    display: grid;
    gap: 8px;
    margin: 0;
    align-content: end;
  }

  .hue-field span {
    display: flex;
    justify-content: space-between;
    align-items: center;
    color: var(--muted);
    font-size: 0.84rem;
  }

  .hue-field output {
    color: var(--primary);
    font: 600 0.78rem/1 var(--font-mono);
  }

  .hue-field input[type='range'] {
    height: 12px;
    min-height: 12px !important;
    padding: 0;
    border: 0;
    border-radius: 999px;
    appearance: none;
    background: linear-gradient(90deg, #ef6b7d, #edbd55, #8bcf7b, #59c8ca, #719ef0, #b47de5, #ef6b7d);
  }

  .slot-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 12px;
  }

  .slot-card {
    display: grid;
    gap: 10px;
    padding: 12px;
  }

  .slot-preview {
    width: 100%;
    aspect-ratio: 16 / 9;
    border-radius: 12px;
    overflow: hidden;
    background: var(--soft);
    border: 1px solid var(--glass-line);
  }

  .slot-preview img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .slot-body {
    display: grid;
    gap: 8px;
  }

  .slot-header strong {
    display: block;
    font-size: 0.92rem;
  }

  .slot-header small {
    display: block;
    color: var(--muted);
    font-size: 0.76rem;
  }

  .slot-tools {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .upload-pill {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 32px;
    padding: 4px 12px;
    border-radius: 9px;
    background: var(--primary-soft);
    border: 1px solid color-mix(in srgb, var(--primary) 26%, transparent);
    color: var(--focus);
    font-size: 0.76rem !important;
    font-weight: 700;
    cursor: pointer;
    margin: 0;
  }

  .upload-pill input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
    min-height: 0 !important;
  }

  .appearance-page :global(.palette-fields),
  .appearance-page :global(.reading-fields) {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    align-items: end;
  }

  /* Picker Dialog */
  .picker-dialog {
    width: min(820px, calc(100vw - 32px));
    max-height: 84dvh;
    padding: 22px;
    border: 1px solid var(--glass-border);
    border-radius: 22px;
    background: var(--surface-raised);
    color: var(--text);
    box-shadow: var(--shadow-md);
  }

  .picker-dialog::backdrop {
    background: rgba(16, 15, 28, 0.54);
    backdrop-filter: blur(5px);
  }

  .picker-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 14px;
  }

  .picker-head p {
    margin: 2px 0 0;
    color: var(--muted);
    font-size: 0.82rem;
  }

  .picker-tabs {
    display: inline-flex;
    gap: 4px;
    padding: 4px;
    margin-bottom: 16px;
    border-radius: 12px;
    background: var(--soft);
  }

  .picker-tabs button {
    min-height: 34px !important;
    padding: 5px 14px;
    border: 0;
    border-radius: 9px;
    background: transparent;
    color: var(--muted);
    font-size: 0.82rem !important;
  }

  .picker-tabs button.active {
    background: var(--surface-raised);
    color: var(--focus);
    font-weight: 700;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
  }

  .picker-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 10px;
    max-height: 52dvh;
    overflow-y: auto;
  }

  .picker-item {
    display: grid;
    gap: 6px;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--canvas);
    text-align: left;
    min-height: 0 !important;
  }

  .picker-item:hover {
    border-color: var(--primary);
    background: var(--primary-soft);
  }

  .picker-item img {
    width: 100%;
    aspect-ratio: 16 / 10;
    object-fit: cover;
    border-radius: 8px;
  }

  .picker-item span {
    font-size: 0.76rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @media (max-width: 780px) {
    .pack-meta-grid,
    .appearance-page :global(.palette-fields),
    .appearance-page :global(.reading-fields) {
      grid-template-columns: 1fr;
    }
    .card-head {
      flex-direction: column;
    }
  }
</style>
