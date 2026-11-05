# 组件与展示逻辑的复用边界

本次整理覆盖全站，先完成后台，再收拢公开站中相同职责的代码。沿用 Svelte 5、TypeScript、原生 HTML 与现有 CSS，不增加组件库依赖。

## 分层

| 位置 | 职责 | 复用入口 |
| --- | --- | --- |
| `src/lib/presentation/` | 与页面无关的格式化、查询链接 | 北京时间、文件大小、重复查询参数 |
| `src/lib/components/ui/` | 原生控件与基础语义 | Select、Field、Notice、Status、Pagination |
| `src/lib/components/workspace/` | 后台结构与业务组件 | PageHeading、Section、ServiceForm、SeriesForm、GroupDirectory、Operation |
| `src/lib/components/public/` | 公开站展示与阅读 | 现有 PageHeading、Metadata、各类列表与 listing-utils |

基础组件继承当前区域的主题变量。公开站继续使用本地 LXGW WenKai，后台保持现有字体与行式布局。页面负责字段宽度和业务组合，选择菜单按内容定宽，并受视口限制。

## 抽取规则

- 职责相同、应当一起变化的结构和行为集中维护；仅有视觉相似不足以合并业务组件。
- 纯样式使用共用 CSS 和变量；结构使用组件；无界面逻辑使用有具体名称的函数。
- Svelte 组件使用类型明确的 props 与 snippets。表单保留原生名称、校验、disabled、绑定、事件及服务端提交能力。
- 简单选择仍用原生 select；搜索、多选等需求需要独立评估后扩展，避免在基础选择框中堆积开关。
- 成功和错误提示统一语义；业务状态到文案和色调的映射归所属业务层。
- 保留已有成熟抽象，公开站各类列表继续复用 listing-utils；特殊编辑器弹窗、上传流程与普通确认操作保持各自业务生命周期。
- 新增页面优先组合这些入口，页面局部 CSS 只描述页面特有布局，避免覆盖共用控件的外观。

## 使用示例

字段使用 `Field` 提供独立标签和描述关联，控件继续使用原生属性。需要响应页面内的选择变化时使用 `bind:value`；普通服务端表单可以只传 `value`。

```svelte
<script lang="ts">
 import Field from '$lib/components/ui/Field.svelte';
 import Select from '$lib/components/ui/Select.svelte';
 let status=$state('unchecked');
</script>

<Field label="人工状态" description="由站长手动维护。">
 {#snippet children(control)}
  <Select {...control} name="status" bind:value={status}>
   <option value="unchecked">未检查</option>
   <option value="available">可用</option>
  </Select>
 {/snippet}
</Field>
```

后台页面使用 `PageHeading` 和 `Section` 组织标题与行式分区，业务内容通过 snippet 组合。跨组件的页面布局选择器需明确穿过边界，例如 `.filters > :global(.ui-field)`；不要继续依赖旧的直接子元素 `label`。

新增业务状态时扩展对应业务模块的文案/色调映射；新增格式化或查询需求时扩展 `presentation` 中的纯函数。基础组件不读取页面数据，也不发起业务请求。

## 验收

检查原生表单值、双向绑定、无 JavaScript 时的提交、键盘与焦点、筛选分页参数、长选项和触屏菜单、前后台字体和主题。页面变更通过源码检查后部署至 Docker 5181，并检查实际页面。
