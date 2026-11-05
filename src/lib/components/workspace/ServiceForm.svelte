<script lang="ts">
  import Select from '$lib/components/ui/Select.svelte';
  import Field from '$lib/components/ui/Field.svelte';
  import { serviceStatuses } from '$lib/workspace/service-status';
  type ServiceValue = {
    id?: string;
    name: string;
    url: string;
    status: string;
    host?: string;
    deployment?: string;
    compose_path?: string;
    is_public?: boolean;
    public_name?: string | null;
    public_description?: string;
    public_url?: string | null;
    public_category?: string;
    sort_order?: number | string;
  };
  let {
    value = {
      name: '',
      url: '',
      status: 'unchecked',
      host: '',
      deployment: '',
      compose_path: '',
      is_public: false,
      public_name: '',
      public_description: '',
      public_url: '',
      public_category: '其他',
      sort_order: 0
    },
    title = '新建服务'
  }: { value?: ServiceValue; title?: string } = $props();
  const service = $derived(value);
</script>

<form method="post" aria-label={title}>
  {#if service.id}<input type="hidden" name="id" value={service.id} />{/if}
  <div class="workspace-fields">
    <div class="workspace-field-pair">
      <Field label="服务名称"
        >{#snippet children(control)}<input
            {...control}
            name="name"
            value={service.name}
            maxlength="100"
            required
          />{/snippet}</Field
      >
      <Field label="人工状态"
        >{#snippet children(control)}<Select {...control} name="status" value={service.status}
            >{#each Object.entries(serviceStatuses) as [status, definition]}<option value={status}
                >{definition.label}</option
              >{/each}</Select
          >{/snippet}</Field
      >
    </div>
    <Field label="地址"
      >{#snippet children(control)}<input
          {...control}
          name="url"
          type="url"
          value={service.url}
          placeholder="https://"
          maxlength="2048"
          required
        />{/snippet}</Field
    >
  </div>
  <fieldset class="service-section">
    <legend>内部部署信息</legend>
    <div class="workspace-fields">
      <div class="workspace-field-pair">
        <Field label="所在主机"
          >{#snippet children(control)}<input
              {...control}
              name="host"
              value={service.host}
              maxlength="120"
              placeholder="例如 tx-vm"
            />{/snippet}</Field
        ><Field label="部署方式"
          >{#snippet children(control)}<input
              {...control}
              name="deployment"
              value={service.deployment}
              maxlength="120"
              placeholder="例如 Docker Compose"
            />{/snippet}</Field
        >
      </div>
      <Field label="Compose 文件或备注"
        >{#snippet children(control)}<input
            {...control}
            name="compose_path"
            value={service.compose_path}
            maxlength="1000"
            placeholder="仅站长可见"
          />{/snippet}</Field
      >
    </div>
  </fieldset>
  <fieldset class="service-section">
    <legend>公开展示</legend><label class="visibility-toggle"
      ><input type="checkbox" name="is_public" checked={service.is_public} /> <span>在访客服务目录中公开</span></label
    >
    <p class="workspace-help">公开后只展示下面的公开名称、说明、分类和访问地址；内部地址与部署信息不会展示。</p>
    <div class="workspace-fields">
      <div class="workspace-field-pair">
        <Field label="公开名称"
          >{#snippet children(control)}<input
              {...control}
              name="public_name"
              value={service.public_name ?? ''}
              maxlength="100"
              placeholder="访客看到的名称"
            />{/snippet}</Field
        ><Field label="公开分类"
          >{#snippet children(control)}<input
              {...control}
              name="public_category"
              value={service.public_category}
              maxlength="80"
              placeholder="例如 音乐"
            />{/snippet}</Field
        >
      </div>
      <Field label="公开说明"
        >{#snippet children(control)}<textarea
            {...control}
            name="public_description"
            rows="3"
            maxlength="1000"
            placeholder="一句话说明用途">{service.public_description}</textarea
          >{/snippet}</Field
      >
      <div class="workspace-field-pair">
        <Field label="前台访问地址"
          >{#snippet children(control)}<input
              {...control}
              name="public_url"
              type="url"
              value={service.public_url ?? ''}
              placeholder="https://"
              maxlength="2048"
            />{/snippet}</Field
        ><Field label="排序"
          >{#snippet children(control)}<input
              {...control}
              name="sort_order"
              type="number"
              value={service.sort_order}
              min="-100000"
              max="100000"
              step="1"
            />{/snippet}</Field
        >
      </div>
    </div>
  </fieldset>
  <p class="workspace-help">
    内部地址仅支持 HTTP(S)，请勿在任一地址中填写账号或密码。服务入口支持 HTTP(S)，登录校验由目标服务处理。
  </p>
  <div class="workspace-actions"><button class="primary">保存服务入口</button></div>
</form>

<style>
  form {
    min-width: 0;
    margin: 0;
  }
  input,
  textarea {
    min-width: 0;
    max-width: 100%;
  }
  .service-section {
    margin: 22px 0 0;
    padding: 16px 0 0;
    border: 0;
    border-top: 1px solid var(--line);
  }
  .service-section legend {
    padding: 0;
    color: var(--text);
    font: 600 0.82rem/1.5 var(--font-display);
  }
  .visibility-toggle {
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 44px;
    margin: 4px 0 6px;
    font-size: 0.82rem;
    cursor: pointer;
  }
  .visibility-toggle input {
    width: 18px;
    height: 18px;
    accent-color: var(--primary);
  }
  .service-section textarea {
    width: 100%;
    resize: vertical;
    line-height: 1.6;
  }
</style>
