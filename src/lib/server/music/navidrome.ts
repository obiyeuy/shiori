import {createHash, randomBytes} from 'node:crypto';
import {env} from '$env/dynamic/private';
export type TrackSummary={id:string;title:string;artist:string;album?:string;duration?:number;coverUrl?:string;streamUrl:string};
const base=()=>env.NAVIDROME_URL||'http://49.233.199.110:4533';
function auth(){const u=env.NAVIDROME_USER,p=env.NAVIDROME_PASSWORD;if(!u||!p)return null;const salt=randomBytes(8).toString('hex');return {u,salt,t:createHash('md5').update(p+salt).digest('hex')}}
async function call(method:string,params:Record<string,string>={}){const a=auth();if(!a)throw new Error('音乐服务尚未配置');const q=new URLSearchParams({v:'1.16.1',c:'personal-site',f:'json',u:a.u,s:a.salt,t:a.t,...params});const r=await fetch(`${base()}/rest/${method}?${q}`,{signal:AbortSignal.timeout(7000)});if(!r.ok)throw new Error('音乐服务暂不可用');const j=await r.json() as {['subsonic-response']?:{status?:string;randomSongs?:{song?:unknown[]}}};const body=j['subsonic-response'];if(body?.status!=='ok')throw new Error('音乐服务认证失败');return body}
export async function listSongs():Promise<TrackSummary[]>{const body=await call('getRandomSongs',{size:'200'});const songs=body.randomSongs?.song??[];return songs.map(item=>{const x=item as Record<string,unknown>;return {id:String(x.id),title:String(x.title||'未命名曲目'),artist:String(x.artist||'未知艺术家'),album:typeof x.album==='string'?x.album:undefined,duration:typeof x.duration==='number'?x.duration:undefined,coverUrl:typeof x.coverArt==='string'?`/api/music/cover/${encodeURIComponent(String(x.id))}`:undefined,streamUrl:`/api/music/stream/${encodeURIComponent(String(x.id))}`}})}
export async function streamSong(id:string,request:Request){const a=auth();if(!a)throw new Error('音乐服务尚未配置');const q=new URLSearchParams({v:'1.16.1',c:'personal-site',f:'json',id,u:a.u,s:a.salt,t:a.t});const headers=new Headers();const range=request.headers.get('range');if(range)headers.set('range',range);const r=await fetch(`${base()}/rest/stream?${q}`,{headers,signal:AbortSignal.timeout(15000)});if(!r.ok)return new Response(JSON.stringify({error:'曲目暂不可播放'}),{status:r.status,headers:{'content-type':'application/json'}});const out=new Headers({'content-type':r.headers.get('content-type')||'audio/mpeg','cache-control':'private, max-age=60'});for(const h of ['content-length','content-range','accept-ranges']){const v=r.headers.get(h);if(v)out.set(h,v)}return new Response(r.body,{status:r.status,headers:out})}

export async function coverSong(id:string){
 const a=auth();if(!a)throw new Error('音乐服务尚未配置');
 const q=new URLSearchParams({v:'1.16.1',c:'personal-site',id,size:'240',u:a.u,s:a.salt,t:a.t});
 const response=await fetch(`${base()}/rest/getCoverArt?${q}`,{signal:AbortSignal.timeout(7000)});
 const type=response.headers.get('content-type')??'';
 if(!response.ok||!type.startsWith('image/'))return new Response(null,{status:404});
 return new Response(response.body,{headers:{'content-type':type,'cache-control':'private, max-age=3600','x-content-type-options':'nosniff'}});
}
