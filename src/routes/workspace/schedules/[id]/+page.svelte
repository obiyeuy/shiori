<script lang="ts">
  import { formatDateTime } from '$lib/presentation/format';
  import '$lib/components/ui/tokens.css';
  let { data, form } = $props();
  const format = (value: string | Date) => formatDateTime(value, { second: '2-digit' });
</script>

<svelte:head><title>排期详情 · 工作台</title></svelte:head>
<main class="page">
  <a href={`/workspace/content/${data.schedule.content_id}/edit`}>返回编辑</a>
  <section class="panel">
    <h1>排期详情</h1>
    <p>固定内容修订 {data.schedule.content_revision} · 排期修订 {data.schedule.revision}</p>
    <p>状态：{data.schedule.status} · Asia/Shanghai {format(data.schedule.run_at)}</p>
    <p>失败次数：{data.schedule.attempts} · {data.schedule.last_error ?? '没有失败记录'}</p>
    {#if data.schedule.next_attempt_at}<p>
        下次重试：{format(data.schedule.next_attempt_at)}
      </p>{/if}{#if form && 'error' in form}<p role="alert" class="error">{form.error}</p>{/if}
    <details>
      <summary>查看固定快照</summary>
      <pre>{JSON.stringify(data.schedule.payload, null, 2)}</pre>
    </details>
    <form method="POST">
      <input type="hidden" name="revision" value={data.schedule.revision} />
      <fieldset disabled={['completed', 'cancelled'].includes(data.schedule.status)}>
        <legend>明确更新排期</legend>
        <p>修改时间不改变快照；更新版本需填写已核对的新修订号。</p>
        <label>新时间（Asia/Shanghai）<input type="datetime-local" name="time" /></label><button
          name="action"
          value="time">仅修改时间</button
        ><label>新内容修订号<input type="number" min="1" name="contentRevision" /></label><button
          name="action"
          value="version">更新为指定稿件快照</button
        >
        <div class="actions">
          <button name="action" value="retry">重试同一版本（重新开始有限重试）</button><button
            class="danger"
            name="action"
            value="cancel">取消排期</button
          >
        </div>
      </fieldset>
    </form>
  </section>
</main>

<style>
  .panel {
    max-width: 720px;
    margin: 24px auto;
  }
  pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .actions {
    margin-top: 16px;
  }
  fieldset {
    border: 0;
    padding: 0;
  }
</style>
