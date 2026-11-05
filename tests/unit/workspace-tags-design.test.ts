import { readSource } from '../helpers/source';
import { expect, it } from 'vitest';
const source = readSource('src/routes/workspace/tags/+page.svelte', 'utf8');
it('keeps single-tag actions discoverable and deletion confirmed', () => {
  expect(source).toContain('aria-expanded={selected===tag.id}');
  expect(source).toContain('重命名');
  expect(source).toContain('确认删除');
  expect(source).toContain('内容本身和历史版本不会删除');
  expect(source).toContain('min-height:44px');
  expect(source).toContain("event.key==='Escape'");
});
