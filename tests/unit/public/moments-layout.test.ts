import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
const list=readFileSync('src/lib/components/public/ContentList.svelte','utf8');
const layout=readFileSync('src/lib/components/public/PublicLayout.svelte','utf8');
describe('moments editorial layout',()=>{
 it('gives the only content child a flexible full-width column',()=>{
  expect(list).toContain('.moments.content-list{border-top');
  expect(list).toContain('.moments.content-list li{padding:26px 0 28px');
  expect(list).toContain('.moments.content-list .summary{display:block;-webkit-line-clamp:initial');
 });
 it('keeps contextual sidebars available on public listings',()=>{
  expect(layout).toContain('<aside class="context-column">');
  expect(layout).toContain(`ContextSidebar kind={home?'home':'listing'}`);
 });
});
