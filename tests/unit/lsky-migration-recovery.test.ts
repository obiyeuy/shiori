import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  bytes: new Uint8Array(),
  receiptPath: '',
  failCheckpoint: false,
  failMapping: false,
  corruptUrl: '',
  uploads: 0
}));

vi.mock('node:fs/promises', async () => {
  const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  return {
    ...actual,
    writeFile: async (...args: Parameters<typeof actual.writeFile>) => {
      if (state.failCheckpoint && String(args[0]).startsWith(state.receiptPath)) {
        await actual.writeFile(args[0], '{broken', args[2]);
        throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' });
      }
      return actual.writeFile(...args);
    },
    open: async (...args: Parameters<typeof actual.open>) => {
      const handle = await actual.open(...args);
      if (state.failCheckpoint && String(args[0]).startsWith(state.receiptPath)) {
        const write = handle.writeFile.bind(handle);
        handle.writeFile = async () => {
          await write('{broken');
          throw Object.assign(new Error('ENOSPC'), { code: 'ENOSPC' });
        };
      }
      return handle;
    }
  };
});

vi.mock('../../src/lib/server/db/client.js', () => ({
  createDbPool: () => ({
    query: async (sql: string, values: unknown[] = []) => {
      if (sql.startsWith('SELECT v.*')) return { rows: state.rows };
      if (sql.startsWith('SELECT count(*)'))
        return { rows: [{ n: state.rows.filter((row) => row.provider === 'local').length }] };
      const row = state.rows.find((item) => item.media_key === values[0] && item.variant === values[1]);
      if (sql.startsWith('SELECT * FROM media_variants')) return { rows: row?.provider === 'lsky' ? [row] : [] };
      if (sql.startsWith('UPDATE media_variants')) {
        if (state.failMapping) throw new Error('Database update interrupted');
        if (!row) throw new Error('Unexpected mapping target');
        Object.assign(row, {
          provider: 'lsky',
          remote_key: values[2],
          remote_url: values[3],
          remote_album_id: values[4],
          file_key: null
        });
        return { rows: [], rowCount: 1 };
      }
      if (sql.startsWith('UPDATE media SET')) return { rows: [], rowCount: 1 };
      throw new Error(`Unexpected test query: ${sql}`);
    },
    end: async () => {}
  })
}));

vi.mock('../../src/lib/server/media/settings.js', () => ({
  loadImageHost: async () => ({
    uploadUrl: 'https://images.test/api/v1/upload',
    imageHost: 'https://images.test',
    albumId: 2,
    token: 'migration-test-token'
  })
}));

vi.mock('../../src/lib/server/media/lsky.js', () => ({
  uploadToLsky: async () => {
    state.uploads++;
    return { url: 'https://images.test/i/display.png', remoteKey: 'remote-display' };
  }
}));

type Entry = {
  mediaKey: string;
  variant: string;
  localPath: string;
  sha256: string;
  url: string;
  remoteKey: string;
};

const mediaKey = '38631485-3946-4c6e-941d-e64047e70a6e';
const originalArgv = process.argv;
let directory: string;
let mediaRoot: string;

function entry(variant: string): Entry {
  return {
    mediaKey,
    variant,
    localPath: join(mediaRoot, `${variant}.png`),
    sha256: createHash('sha256').update(state.bytes).digest('hex'),
    url: `https://images.test/i/${variant}.png`,
    remoteKey: `remote-${variant}`
  };
}

function mapping(item: Entry, provider = 'lsky') {
  return {
    media_key: item.mediaKey,
    variant: item.variant,
    mime: 'image/png',
    original_mime: 'image/png',
    name: `${item.variant}.png`,
    bytes: state.bytes.length,
    provider,
    file_key: provider === 'local' ? `${item.variant}.png` : null,
    remote_key: provider === 'lsky' ? item.remoteKey : null,
    remote_url: provider === 'lsky' ? item.url : null,
    remote_album_id: provider === 'lsky' ? 2 : null
  };
}

async function runMigration() {
  vi.resetModules();
  process.argv = [process.execPath, 'scripts/migrate-lsky-media.ts', '--upload'];
  return import('../../scripts/migrate-lsky-media');
}

async function runCleanup() {
  vi.resetModules();
  process.argv = [process.execPath, 'scripts/cleanup-migrated-lsky-media.ts', '--delete-local'];
  return import('../../scripts/cleanup-migrated-lsky-media');
}

beforeEach(async () => {
  directory = await mkdtemp(join(await realpath(tmpdir()), 'personal-site-lsky-recovery-'));
  mediaRoot = join(directory, 'media');
  await mkdir(mediaRoot);
  state.receiptPath = join(directory, 'receipt.json');
  state.bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ffffff' } })
    .png()
    .toBuffer();
  state.rows = [];
  state.failCheckpoint = false;
  state.failMapping = false;
  state.corruptUrl = '';
  state.uploads = 0;
  vi.stubEnv('LSKY_MIGRATION_ROOT', mediaRoot);
  vi.stubEnv('LSKY_MIGRATION_RECEIPT', state.receiptPath);
  vi.stubGlobal(
    'fetch',
    async (url: string) =>
      new Response(url === state.corruptUrl ? new Uint8Array([1, 2, 3]) : new Uint8Array(state.bytes))
  );
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(async () => {
  state.failCheckpoint = false;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  process.argv = originalArgv;
  await rm(directory, { recursive: true, force: true });
});

describe('Lsky migration recovery', () => {
  it('preserves the last valid receipt when the next checkpoint runs out of disk space', async () => {
    const previous = JSON.stringify([entry('original')]);
    const next = entry('display');
    await writeFile(state.receiptPath, previous);
    await writeFile(next.localPath, state.bytes);
    state.rows = [mapping(next, 'local')];
    state.failCheckpoint = true;

    await expect(runMigration()).rejects.toThrow('ENOSPC');

    expect(await readFile(state.receiptPath, 'utf8')).toBe(previous);
    expect(state.rows[0].provider).toBe('local');
    expect((await readdir(directory)).sort()).toEqual(['media', 'receipt.json']);
  });

  it('reuses a saved upload after a database update interruption', async () => {
    const image = entry('display');
    await writeFile(image.localPath, state.bytes);
    state.rows = [mapping(image, 'local')];
    state.failMapping = true;

    await expect(runMigration()).rejects.toThrow('Database update interrupted');
    expect(JSON.parse(await readFile(state.receiptPath, 'utf8'))).toEqual([image]);
    expect((await stat(state.receiptPath)).mode & 0o777).toBe(0o600);
    state.failMapping = false;
    await expect(runMigration()).resolves.toBeDefined();

    expect(state.uploads).toBe(1);
    expect(state.rows[0]).toMatchObject({ provider: 'lsky', file_key: null, remote_url: image.url });
  });

  it('can rerun after all mappings are remote and the old directory is removed', async () => {
    const image = entry('display');
    await writeFile(state.receiptPath, JSON.stringify([image]));
    state.rows = [mapping(image)];
    await rm(mediaRoot, { recursive: true });

    await expect(runMigration()).resolves.toBeDefined();

    expect(state.uploads).toBe(0);
    expect(state.rows[0].remote_url).toBe(image.url);
  });
});

describe('Lsky cleanup recovery', () => {
  it('resumes with only the remaining originals after partial deletion', async () => {
    const images = [entry('original'), entry('display')];
    await writeFile(state.receiptPath, JSON.stringify(images));
    await writeFile(images[1].localPath, state.bytes);
    state.rows = images.map((image) => mapping(image));

    await expect(runCleanup()).resolves.toBeDefined();

    await expect(stat(mediaRoot)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(JSON.parse(await readFile(state.receiptPath, 'utf8'))).toEqual(images);
  });

  it('safely reruns after the verified directory is already removed', async () => {
    const images = [entry('original'), entry('display')];
    await writeFile(state.receiptPath, JSON.stringify(images));
    state.rows = images.map((image) => mapping(image));
    await rm(mediaRoot, { recursive: true });

    await expect(runCleanup()).resolves.toBeDefined();

    await expect(stat(mediaRoot)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('still rejects a changed database mapping when local files are already absent', async () => {
    const image = entry('display');
    await writeFile(state.receiptPath, JSON.stringify([image]));
    state.rows = [{ ...mapping(image), remote_url: 'https://images.test/i/replaced.png' }];
    await rm(mediaRoot, { recursive: true });

    await expect(runCleanup()).rejects.toThrow('Remote registration does not match');
  });

  it('checks absent originals remotely before deleting any remaining file', async () => {
    const images = [entry('original'), entry('display')];
    await writeFile(state.receiptPath, JSON.stringify(images));
    await writeFile(images[1].localPath, state.bytes);
    state.rows = images.map((image) => mapping(image));
    state.corruptUrl = images[0].url;

    await expect(runCleanup()).rejects.toThrow('Remote image failed');

    expect(await readFile(images[1].localPath)).toEqual(Buffer.from(state.bytes));
  });

  it('keeps all files when the directory includes an unrelated document', async () => {
    const image = entry('display');
    const unrelated = join(mediaRoot, 'personal-note.txt');
    await writeFile(state.receiptPath, JSON.stringify([image]));
    await writeFile(image.localPath, state.bytes);
    await writeFile(unrelated, 'keep this document');
    state.rows = [mapping(image)];

    await expect(runCleanup()).rejects.toThrow('Directory contains files outside');

    expect(await readFile(unrelated, 'utf8')).toBe('keep this document');
    expect(await readFile(image.localPath)).toEqual(Buffer.from(state.bytes));
  });

  it('keeps a remaining local file that changed after migration', async () => {
    const image = entry('display');
    await writeFile(state.receiptPath, JSON.stringify([image]));
    await writeFile(image.localPath, 'new user content');
    state.rows = [mapping(image)];

    await expect(runCleanup()).rejects.toThrow('Local file changed');

    expect(await readFile(image.localPath, 'utf8')).toBe('new user content');
  });

  it('rejects a symlink root without deleting the target image', async () => {
    const image = entry('display');
    await writeFile(state.receiptPath, JSON.stringify([image]));
    await writeFile(image.localPath, state.bytes);
    const link = join(directory, 'media-link');
    await symlink(mediaRoot, link);
    state.rows = [mapping(image)];
    vi.stubEnv('LSKY_MIGRATION_ROOT', link);

    await expect(runCleanup()).rejects.toThrow('Unsafe migration directory');

    expect(await readFile(image.localPath)).toEqual(Buffer.from(state.bytes));
  });
});
