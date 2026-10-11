import {afterEach,expect,it,vi} from 'vitest';
vi.mock('$env/dynamic/private',()=>({env:{NAVIDROME_URL:'https://music.invalid',NAVIDROME_USER:'test-user',NAVIDROME_PASSWORD:'test-password'}}));
vi.mock('$lib/server/music/navidrome',()=>import('../../src/lib/server/music/navidrome'));
import {GET as playlist} from '../../src/routes/api/music/playlist/+server';
import {GET as stream} from '../../src/routes/api/music/stream/[id]/+server';
afterEach(()=>vi.unstubAllGlobals());
it('serves normal and valid empty playlists with local encoded URLs',async()=>{
 for(const songs of [[],[{id:'a/b',title:'晚风',artist:'歌手'}]]){
  vi.stubGlobal('fetch',async()=>Response.json({'subsonic-response':{status:'ok',randomSongs:{song:songs}}}));
  const response=await playlist();expect(response.status).toBe(200);expect(await response.json()).toEqual({items:songs.length?[{id:'a/b',title:'晚风',artist:'歌手',streamUrl:'/api/music/stream/a%2Fb'}]:[]});
 }
});
it('serves malformed data as unavailable and authentication as a distinct safe failure',async()=>{
 for(const [raw,status,error] of [[{'subsonic-response':{status:'ok',randomSongs:{song:{}}}},503,'音乐服务暂不可用'],[{'subsonic-response':{status:'failed',error:{code:40,message:'token=secret'}}},502,'音乐服务认证失败']] as const){
  vi.stubGlobal('fetch',async()=>Response.json(raw));const response=await playlist();expect(response.status).toBe(status);expect(await response.json()).toEqual({error});
 }
});
it('does not expose fetch exception details through the playlist or stream HTTP route',async()=>{
 vi.stubGlobal('fetch',async()=>{throw new Error('https://music.invalid?u=user&t=secret&s=salt');});
 const response=await playlist();expect(response.status).toBe(503);expect(await response.json()).toEqual({error:'音乐服务暂不可用'});
 const audio=await stream({params:{id:'a'},request:new Request('http://localhost/api/music/stream/a')} as Parameters<typeof stream>[0]);expect(audio.status).toBe(503);expect(await audio.json()).toEqual({error:'曲目暂不可播放'});
});
