<script lang="ts">
 import {untrack,onMount} from 'svelte';

 type SeriesValue={id?:string;name:string;description:string;cover?:string|null;status:string;archived:boolean;members:string[]};
 type ContentItem={id:string;title:string};
 let {value,content}:{value:SeriesValue;content:ContentItem[]}=$props();
 let ready=$state(false);
 onMount(()=>{ready=true;});
 let fields=$state(untrack(()=>({...value})));
 let members=$state(untrack(()=>[...value.members]));
 let selection=$state('');

 function titleFor(id:string){return content.find(item=>item.id===id)?.title??id;}
 function move(index:number,direction:number){
  const next=[...members];
  [next[index],next[index+direction]]=[next[index+direction],next[index]];
  members=next;
 }
 function remove(id:string){members=members.filter(item=>item!==id);}
 function addMember(){
  if(!selection)return;
  members=[...members,selection];
  selection='';
 }
</script>

<form method="post" class="series-form">
 <fieldset disabled={!ready} class="editor">
  {#if value.id}<input type="hidden" name="id" value={value.id}/>{/if}

  <section class="form-section" aria-labelledby={`series-details-${value.id??'new'}`}>
   <div class="section-copy">
    <p class="section-kicker">SERIES DETAILS</p>
    <h2 id={`series-details-${value.id??'new'}`}>系列信息</h2>
    <p>把阅读入口整理成一个清楚的主题，公开状态会影响访客是否能找到它。</p>
   </div>
   <div class="field-grid">
    <label>系列名称<input name="name" bind:value={fields.name} maxlength="100" required autocomplete="off"/></label>
    <label class="field-wide">简介<textarea name="description" maxlength="2000" bind:value={fields.description}></textarea></label>
    <label>封面媒体键<span class="optional">可选</span><input name="cover" bind:value={fields.cover}/></label>
    <label>公开状态<select class="select-field" name="status" bind:value={fields.status}><option value="draft">草稿，仅自己可见</option><option value="public">公开，公开成员可被阅读</option></select></label>
    <label class="check"><input type="checkbox" name="archived" value="yes" bind:checked={fields.archived}/><span>归档系列（仍可公开阅读，退出主动推荐）</span></label>
   </div>
  </section>

  <section class="form-section member-section" aria-labelledby={`series-members-${value.id??'new'}`}>
   <div class="section-copy">
    <p class="section-kicker">READING ORDER</p>
    <h2 id={`series-members-${value.id??'new'}`}>成员顺序</h2>
    <p>成员只改变系列中的阅读顺序，不会删除或撤回内容。</p>
   </div>
   <div class="member-editor">
    {#if members.length}
     <ol class="member-list" aria-label="系列成员顺序">
      {#each members as id,index (id)}
       <li class="member-row">
        <input type="hidden" name="member" value={id}/>
        <span class="member-position" aria-hidden="true">{String(index+1).padStart(2,'0')}</span>
        <span class="member-title">{titleFor(id)}</span>
        <div class="member-actions">
         <button type="button" class="quiet-button" disabled={index===0} onclick={()=>move(index,-1)} aria-label={`上移 ${titleFor(id)}`}>上移</button>
         <button type="button" class="quiet-button" disabled={index===members.length-1} onclick={()=>move(index,1)} aria-label={`下移 ${titleFor(id)}`}>下移</button>
         <button type="button" class="remove-button" onclick={()=>remove(id)}>移出</button>
        </div>
       </li>
      {/each}
     </ol>
    {:else}
     <p class="empty-members" role="status">尚无成员。先从下方选择文章或笔记。</p>
    {/if}

    <div class="member-add">
     <label>添加文章或笔记<select class="select-field" aria-label="添加文章或笔记" bind:value={selection}><option value="">请选择</option>{#each content.filter(item=>!members.includes(item.id)) as item}<option value={item.id}>{item.title}</option>{/each}</select></label>
     <button type="button" class="secondary-button" disabled={!selection} onclick={addMember}>添加成员</button>
    </div>
   </div>
  </section>

  <footer class="form-footer">
   <p>只有点击保存后才生效。</p>
   <button type="submit" class="primary">保存系列</button>
  </footer>
 </fieldset>
</form>

<style>
 .series-form{margin:0;padding:0}
 .editor{min-width:0;margin:0;padding:0;border:0}
 .form-section{display:grid;grid-template-columns:minmax(180px,.58fr) minmax(0,1.42fr);gap:38px;padding:25px 0;border-top:1px solid var(--line)}
 .section-copy h2{margin:6px 0 5px;font-size:1.05rem;letter-spacing:-.02em}
 .section-copy>p:last-child{max-width:240px;margin:0;color:var(--muted);font-size:.75rem;line-height:1.65}
 .section-kicker{margin:0;color:var(--muted);font:600 .62rem/1.4 var(--font-mono);letter-spacing:.15em}
 .field-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px 18px;min-width:0}
 label{display:grid;gap:5px;min-width:0;color:var(--muted);font-size:.74rem}
 label input,label textarea,label select{width:100%;min-width:0;margin:0;font-size:.82rem}
 .field-wide{grid-column:1/-1}
 textarea{min-height:84px;resize:vertical}
 .optional{margin-left:5px;color:var(--muted);font-size:.68rem}
 .select-field{appearance:none;padding-right:34px;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-position:calc(100% - 16px) 50%,calc(100% - 11px) 50%;background-size:5px 5px,5px 5px;background-repeat:no-repeat}
 .check{display:flex;grid-column:1/-1;align-items:center;gap:8px;min-height:44px;color:var(--text)}
 .check input{width:auto;min-width:18px;margin:0}
 .member-section{padding-bottom:8px}
 .member-editor{min-width:0}
 .member-list{margin:0;padding:0;list-style:none;border-bottom:1px solid var(--line)}
 .member-row{display:grid;grid-template-columns:32px minmax(0,1fr) auto;gap:12px;align-items:center;padding:11px 0;border-top:1px solid var(--line)}
 .member-position{color:var(--muted);font:600 .68rem/1 var(--font-mono)}
 .member-title{min-width:0;overflow-wrap:anywhere;color:var(--text);font-size:.82rem}
 .member-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px}
 .quiet-button,.remove-button,.secondary-button{min-height:40px;padding:7px 11px;border-color:var(--line);background:transparent;color:var(--focus);font-size:.74rem;font-weight:700}
 .quiet-button:hover,.secondary-button:hover{background:var(--soft);border-color:var(--focus)}
 .remove-button{border-color:transparent;color:var(--muted)}
 .remove-button:hover{background:color-mix(in srgb,var(--error) 9%,transparent);border-color:var(--error);color:var(--error)}
 .member-add{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:end;padding-top:16px}
 .empty-members{margin:0;padding:15px 0;color:var(--muted);font-size:.8rem}
 .form-footer{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:20px 0 8px;border-top:1px solid var(--line)}
 .form-footer p{margin:0;color:var(--muted);font-size:.74rem}
 .primary{min-height:44px;padding-inline:16px;background:var(--primary);border-color:transparent;color:var(--on-primary);font-weight:700}
 .primary:hover{background:var(--focus)}
 @media(max-width:800px){
  .form-section{grid-template-columns:1fr;gap:14px;padding:21px 0}
  .section-copy>p:last-child{max-width:600px}
 }
 @media(max-width:560px){
  .field-grid{grid-template-columns:1fr}
  .field-wide,.check{grid-column:auto}
  .member-row{grid-template-columns:28px minmax(0,1fr);gap:8px}
  .member-actions{grid-column:2;justify-content:flex-start}
  .member-add{grid-template-columns:1fr}
  .member-add button,.form-footer button{width:100%}
  .form-footer{display:grid;justify-items:start;gap:12px}
 }
</style>
