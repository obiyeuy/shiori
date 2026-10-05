export type Track={id:string;title:string;artist:string;album?:string;streamUrl:string;duration?:number;coverUrl?:string};
export type MusicState={track:Track;progress:number;volume:number};
export const MUSIC_STORAGE_KEY='personal-site:music:v1';
export function filterTracks(tracks:Track[],query:string){
 const term=query.trim().toLocaleLowerCase();
 return term?tracks.filter(track=>[track.title,track.artist,track.album??''].some(text=>text.toLocaleLowerCase().includes(term))):tracks;
}
export function formatTime(value:number){
 if(!Number.isFinite(value)||value<0)return '0:00';
 return `${Math.floor(value/60)}:${Math.floor(value%60).toString().padStart(2,'0')}`;
}
export function readMusicState(raw:string|null):MusicState|null{
 try{
  const value=JSON.parse(raw??'null');const track=value?.track;
  if(!track||typeof track.id!=='string'||!track.id||typeof track.title!=='string'||typeof track.artist!=='string'||track.streamUrl!==`/api/music/stream/${encodeURIComponent(track.id)}`)return null;
  const clean:Track={id:track.id,title:track.title,artist:track.artist,streamUrl:track.streamUrl};
  if(typeof track.album==='string')clean.album=track.album;
  if(typeof track.duration==='number'&&Number.isFinite(track.duration)&&track.duration>0)clean.duration=track.duration;
  if(track.coverUrl===`/api/music/cover/${encodeURIComponent(track.id)}`)clean.coverUrl=track.coverUrl;
  const progress=typeof value.progress==='number'&&Number.isFinite(value.progress)?Math.max(0,Math.min(value.progress,clean.duration??Number.MAX_SAFE_INTEGER)):0;
  const volume=typeof value.volume==='number'&&Number.isFinite(value.volume)?Math.max(0,Math.min(value.volume,1)):1;
  return {track:clean,progress,volume};
 }catch{return null;}
}
