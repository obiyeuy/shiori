import {it,expect,afterAll} from 'vitest';
import {randomUUID} from 'node:crypto';
import {testDatabase} from '../helpers/database.js';
import {ContentRepository} from '../../src/lib/server/content/repository.js';
import {PublicationService} from '../../src/lib/server/publish/service.js';
import {getHomeData,getPublicListing,getPublicDetail,publicCollection,getPublicUpdates} from '../../src/lib/server/public-queries.js';
import {searchPublic} from '../../src/lib/server/search/query.js';
import {readingMinutes} from '../../src/lib/content/public.js';
const db=await testDatabase();afterAll(()=>db.end());const repo=new ContentRepository(db);const pub=new PublicationService(db);
it('sends compact cards with real tags and original-case snippets, preserving full detail and reading minutes',async()=>{
 const id=await repo.createContent('article'),tag=randomUUID();await db.query('INSERT INTO tags(id,name) VALUES($1,$2)',[tag,'长文标签']);
 const body='OriginalCase Needle '+ '😀'.repeat(3500);
 await repo.saveDraft(id,{title:'长文标题',summary:'短摘要',slug:'long-card',body,tags:[tag]},0);
 await pub.publishNow(id,{key:randomUUID(),revision:1,expectedScheduleRevision:null});
 const home=await getHomeData(db),listing=await getPublicListing(db,'article'),collection=await publicCollection(db,'tag',tag),search=await searchPublic(db,{q:'needle'}),updates=await getPublicUpdates(db);
 for(const card of [home.updates[0],listing.items[0],collection!.items[0],search.items[0],updates.items[0]]){
  expect(card.tag_names).toEqual(['长文标签']);expect(card.reading_minutes).toBe(readingMinutes(body));
  expect(card).not.toHaveProperty('body_text');expect(card).not.toHaveProperty('rendered_html');expect(card).not.toHaveProperty('search_body');expect(card).not.toHaveProperty('__reading_body');
  expect(card.payload).not.toHaveProperty('body');expect(JSON.stringify(card).length).toBeLessThan(2500);
 }
 expect(search.error).toBeNull();expect(search.items[0].snippet).toContain('OriginalCase Needle');
 const detail=await getPublicDetail(db,'article','long-card');expect(detail).toHaveProperty('rendered_html');expect(detail).toHaveProperty('payload.body',body);if(detail&&'first_published_at' in detail)expect(new Date(detail.update_at!).getTime()).toBe(new Date(detail.first_published_at).getTime());
 await repo.saveDraft(id,{body:body+' 更新'},1);await pub.publishNow(id,{key:randomUUID(),revision:2,expectedScheduleRevision:null,important:true});
 const updated=await getPublicDetail(db,'article','long-card');expect(updated&&'update_at' in updated&&new Date(updated.update_at!).getTime()).toBeGreaterThan(new Date(detail&&'first_published_at' in detail?detail.first_published_at:0).getTime());
});
