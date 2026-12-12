import { expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, writeFile, symlink, readlink, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const script = resolve('ops/sync-content.sh');
async function setup(activeNames = ['one'], remoteNames = ['one']) {
  const base = resolve('.local/verification');
  await mkdir(base, { recursive: true });
  const directory = await mkdtemp(resolve(base, 'content-sync-'));
  const root = resolve(directory, 'content'),
    remote = resolve(directory, 'remote'),
    bin = resolve(directory, 'bin'),
    status = resolve(directory, 'status');
  await mkdir(resolve(root, 'slot-a/articles'), { recursive: true });
  await mkdir(remote);
  await mkdir(bin);
  for (const name of activeNames) await writeFile(resolve(root, 'slot-a/articles', name + '.md'), '# ' + name);
  await mkdir(resolve(remote, 'articles'));
  for (const name of remoteNames) await writeFile(resolve(remote, 'articles', name + '.md'), '# ' + name);
  await symlink('slot-a', resolve(root, 'current'));
  const programs = {
    flock: `import fcntl,sys\ntry: fcntl.flock(int(sys.argv[-1]), fcntl.LOCK_EX | fcntl.LOCK_NB)\nexcept OSError: sys.exit(1)\n`,
    rclone: `import os,sys,pathlib,shutil,json\na=sys.argv[1:]\nwith open(os.environ['TEST_SYNC_LOG'],'a') as f: f.write(json.dumps(a)+'\\n')\nremote=pathlib.Path(os.environ['TEST_SYNC_REMOTE'])\nif a[0]=='lsd': sys.exit(int(os.environ.get('TEST_LSD_FAIL','0')))\nif a[0]=='lsf':\n for p in sorted(remote.rglob('*.md')): print(p.relative_to(remote).as_posix())\nif a[0]=='sync':\n if os.environ.get('TEST_SYNC_FAIL')=='1': sys.exit(9)\n shutil.copytree(remote,a[2],dirs_exist_ok=True)\n`,
    node: `import os,sys\nwith open(os.environ['TEST_SYNC_LOG'],'a') as f: f.write('verify\\n')\nsys.exit(int(os.environ.get('TEST_VERIFY_FAIL','0')))\n`,
    mv: `import os,sys\nos.replace(sys.argv[-2],sys.argv[-1])\n`
  };
  for (const [name, source] of Object.entries(programs))
    await writeFile(resolve(bin, name), '#!/usr/bin/env python3\n' + source, { mode: 0o700 });
  const log = resolve(directory, 'calls.jsonl');
  await writeFile(log, '');
  const run = (extra: Record<string, string> = {}) =>
    spawnSync('/bin/sh', [script], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        CONTENT_HOST_ROOT: root,
        STATUS_PATH: status,
        CONTENT_REMOTE: 'content:notes',
        APP_ROOT: directory,
        TEST_SYNC_LOG: log,
        TEST_SYNC_REMOTE: remote,
        ALLOW_BULK_DELETE: '0',
        CONTENT_VERIFY_IMAGE: '',
        ...extra
      }
    });
  const records = async () =>
    Promise.all(
      (await readdir(resolve(status, 'content-sync'))).map(async (file) =>
        JSON.parse(await readFile(resolve(status, 'content-sync', file), 'utf8'))
      )
    );
  return { root, run, log, records };
}
it('syncs only into the inactive slot with bounded deletes, verifies, then atomically switches a relative pointer', async () => {
  const f = await setup();
  const result = f.run();
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  expect(await readlink(resolve(f.root, 'current'))).toBe('slot-b');
  expect(await readFile(resolve(f.root, 'slot-a/articles/one.md'), 'utf8')).toBe('# one');
  const log = await readFile(f.log, 'utf8');
  for (const option of [
    '--delete-after',
    '--max-delete',
    '30',
    '--transfers',
    '2',
    '--checkers',
    '4',
    '--tpslimit',
    '3'
  ])
    expect(log).toContain(option);
  expect(log.indexOf('lsd')).toBeLessThan(log.indexOf('lsf'));
  expect(log.indexOf('sync')).toBeLessThan(log.indexOf('verify'));
  expect((await f.records()).map((record) => record.state).sort()).toEqual(['running', 'success']);
});
it('stops on authentication failure before transferring or changing current', async () => {
  const f = await setup();
  expect(f.run({ TEST_LSD_FAIL: '7' }).status).toBe(7);
  expect(await readlink(resolve(f.root, 'current'))).toBe('slot-a');
  expect(await readFile(f.log, 'utf8')).not.toContain('sync');
  expect((await f.records()).some((record) => record.state === 'failure')).toBe(true);
});
it('refuses a zero-Markdown source', async () => {
  const f = await setup(['one'], []);
  expect(f.run().status).toBe(1);
  expect(await readFile(f.log, 'utf8')).not.toContain('["sync"');
});
it('counts deleted paths rather than net totals and enforces both deletion thresholds', async () => {
  const f = await setup(['a', 'b', 'c', 'd'], ['a', 'b', 'x', 'y']);
  const result = f.run();
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Deletion guard: 2 of 4');
  expect(await readlink(resolve(f.root, 'current'))).toBe('slot-a');
  const g = await setup(
    Array.from({ length: 40 }, (_, i) => `post-${i}`),
    Array.from({ length: 34 }, (_, i) => `post-${i}`)
  );
  expect(g.run().status).toBe(1);
});
it('allows an explicit bulk change while retaining rclone hard bounds', async () => {
  const f = await setup(['a', 'b', 'c', 'd'], ['a']);
  expect(f.run({ ALLOW_BULK_DELETE: '1' }).status).toBe(0);
  expect(await readFile(f.log, 'utf8')).toContain('--max-delete');
});
it('retains the active slot when transfer or post-transfer verification fails', async () => {
  const f = await setup();
  expect(f.run({ TEST_SYNC_FAIL: '1' }).status).toBe(9);
  expect(await readlink(resolve(f.root, 'current'))).toBe('slot-a');
  expect(await readFile(f.log, 'utf8')).not.toContain('verify');
  const g = await setup();
  expect(g.run({ TEST_VERIFY_FAIL: '1' }).status).toBe(1);
  expect(await readlink(resolve(g.root, 'current'))).toBe('slot-a');
});
it('rejects unexpected inactive-slot symlinks before any sync', async () => {
  const f = await setup();
  await symlink('slot-a', resolve(f.root, 'slot-b'));
  expect(f.run().status).toBe(1);
  expect(await readFile(f.log, 'utf8')).not.toContain('["sync"');
});
