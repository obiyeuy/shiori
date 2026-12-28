import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';

const manifest = JSON.parse(readFileSync('static/fonts/wenkai-v2/manifest.json', 'utf8')) as {
  shards: { file: string; weight: number; group: string; points: number[]; bytes: number }[];
};
it('keeps UI glyphs in one core per weight, with complete matching and disjoint Unicode ranges', () => {
  const sets: Set<number>[] = [];
  const css = readFileSync('src/lib/components/ui/fonts.css', 'utf8');
  for (const weight of [400, 700]) {
    const entries = manifest.shards.filter((shard) => shard.weight === weight);
    expect(entries.filter((shard) => shard.group === 'core')).toHaveLength(1);
    const points = new Set<number>();
    for (const entry of entries) {
      expect(css).toContain(`/fonts/wenkai-v2/${entry.file}`);
      const body = readFileSync(`static/fonts/wenkai-v2/${entry.file}`);
      expect(body.byteLength).toBe(entry.bytes);
      expect(entry.file).toContain(createHash('sha256').update(body).digest('hex').slice(0, 12));
      for (const point of entry.points) {
        expect(points.has(point)).toBe(false);
        points.add(point);
      }
    }
    expect(points.size).toBe(46490);
    const core = new Set(entries.find((shard) => shard.group === 'core')!.points);
    for (const char of '首页文章笔记动态作品搜索保持好奇让热爱慢慢生长音乐空间↗‹›負けヒロイン')
      expect(core.has(char.codePointAt(0)!)).toBe(true);
    sets.push(points);
  }
  expect(sets[0]).toEqual(sets[1]);
  expect(css).not.toMatch(/Noto Sans/);
});
