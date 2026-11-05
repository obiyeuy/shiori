import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe,expect,it} from 'vitest';

const source=()=>readFileSync(resolve(process.cwd(),'src/lib/components/editor/CodeEditor.svelte'),'utf8');

describe('Markdown editor rendering mode',()=>{
 it('uses Vditor instant rendering in the shared editor surface',()=>{
  const page=source();
  expect(page).toContain("import('vditor')");
  expect(page).toContain("mode:'ir'");
  expect(page).toContain("cache:{enable:false}");
 });
});
