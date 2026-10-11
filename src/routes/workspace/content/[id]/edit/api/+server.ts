import {json} from '@sveltejs/kit';
import {getDb} from '$lib/server/db/client';
import {ContentRepository} from '$lib/server/content/repository';
import {EditorService} from '$lib/server/content/editor';
import {renderMarkdown} from '$lib/server/markdown/render';
import {requireOwner} from '$lib/server/auth/require-owner';
import {EditorInputError,parseEditRequest,editorErrorMessage} from '$lib/server/content/editor-input';
import type {RequestHandler} from './$types';
export const POST:RequestHandler=async event=>{
 requireOwner(event);const id=event.params.id;
 try{
  if(Number(event.request.headers.get('content-length'))>2*1024*1024)return json({error:'请求过大'},{status:413});
  let raw:unknown;try{raw=await event.request.json();}catch{throw new EditorInputError();}
  const input=parseEditRequest(raw);
  if(input.action==='preview')return json(await renderMarkdown(input.body,'preview'));
  if(input.action==='save'){
   const result=await new ContentRepository(getDb()).saveDraft(id,input.patch,input.revision);
   return json({...result,savedAt:new Date().toISOString()},{status:'kind'in result?409:200});
  }
  const editor=new EditorService(getDb());
  if(input.action==='snapshot')return json({versionId:await editor.snapshot(id,input.revision,'manual')});
  const result=await editor.restoreVersion(id,input.versionId,input.revision);return json(result,{status:'kind'in result?409:200});
 }catch(e){return json({error:editorErrorMessage(e)},{status:400});}
};
