import {createHash, randomBytes} from 'node:crypto';
import {env} from '$env/dynamic/private';
import {fetchStreamResponse} from './stream.js';
import {MusicServiceError,parseRandomSongsResponse,type TrackSummary} from './playlist.js';
export {MusicServiceError,parseRandomSongsResponse,type TrackSummary} from './playlist.js';
const base=()=>env.NAVIDROME_URL||'http://49.233.199.110:4533';
function auth(){const u=env.NAVIDROME_USER,p=env.NAVIDROME_PASSWORD;if(!u||!p)return null;const salt=randomBytes(8).toString('hex');return {u,salt,t:createHash('md5').update(p+salt).digest('hex')}}
async function call(method:string,params:Record<string,string>={}):Promise<unknown>{
 const a=auth();if(!a)throw new MusicServiceError('not-configured');
 const q=new URLSearchParams({v:'1.16.1',c:'personal-site',f:'json',u:a.u,s:a.salt,t:a.t,...params});
 let response:Response;
 try{response=await fetch(`${base()}/rest/${method}?${q}`,{signal:AbortSignal.timeout(7000)});}catch{throw new MusicServiceError('unavailable');}
 if(!response.ok)throw new MusicServiceError(response.status===401||response.status===403?'authentication':'unavailable');
 try{return await response.json();}catch{throw new MusicServiceError('invalid-response');}
}
export async function listSongs():Promise<TrackSummary[]>{return parseRandomSongsResponse(await call('getRandomSongs',{size:'200'}));}
export async function streamSong(id:string,request:Request){const a=auth();if(!a)throw new MusicServiceError('not-configured');const q=new URLSearchParams({v:'1.16.1',c:'personal-site',f:'json',id,u:a.u,s:a.salt,t:a.t});const headers=new Headers();const range=request.headers.get('range');if(range)headers.set('range',range);const r=await fetchStreamResponse(`${base()}/rest/stream?${q}`,{headers,signal:request.signal});if(!r.ok)return new Response(JSON.stringify({error:'曲目暂不可播放'}),{status:r.status,headers:{'content-type':'application/json'}});const out=new Headers({'content-type':r.headers.get('content-type')||'audio/mpeg','cache-control':'private, max-age=60'});for(const h of ['content-length','content-range','accept-ranges']){const v=r.headers.get(h);if(v)out.set(h,v)}return new Response(r.body,{status:r.status,headers:out})}

export async function coverSong(id:string){
 const a=auth();if(!a)throw new MusicServiceError('not-configured');
 const q=new URLSearchParams({v:'1.16.1',c:'personal-site',id,size:'240',u:a.u,s:a.salt,t:a.t});
 const response=await fetch(`${base()}/rest/getCoverArt?${q}`,{signal:AbortSignal.timeout(7000)});
 const type=response.headers.get('content-type')??'';
 if(!response.ok||!type.startsWith('image/'))return new Response(null,{status:404});
 return new Response(response.body,{headers:{'content-type':type,'cache-control':'private, max-age=3600','x-content-type-options':'nosniff'}});
}
