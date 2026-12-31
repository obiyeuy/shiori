import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ dev: true, writeFile: vi.fn(), rename: vi.fn(), unlink: vi.fn() }));
vi.mock('$app/environment', () => ({
  get dev() {
    return state.dev;
  }
}));
vi.mock('node:fs/promises', async (original) => ({
  ...(await original<typeof import('node:fs/promises')>()),
  writeFile: state.writeFile,
  rename: state.rename,
  unlink: state.unlink
}));
import { saveThemeStudio, savePublicTheme } from '../../src/lib/server/workspace/themes.js';
import { BUILTIN_THEME_PACKS, DEFAULT_THEME_STUDIO_CONFIG } from '../../src/lib/theme/packs.js';
import { actions, load } from '../../src/routes/workspace/appearance/+page.server';
const event = { locals: { owner: { userId: 'owner' } } } as any;
beforeEach(() => {
  vi.resetAllMocks();
  state.unlink.mockResolvedValue(undefined);
  state.dev = true;
});
afterEach(() => {
  state.dev = true;
});
it('validates configuration and publishes a single JSON file by atomic rename in development', async () => {
  const config = { ...DEFAULT_THEME_STUDIO_CONFIG, workspaceBackdrop: 'minimal' as const };
  expect(await saveThemeStudio(config)).toEqual(config);
  const [temporary, bytes, options] = state.writeFile.mock.calls[0];
  expect(temporary).toMatch(/src\/lib\/config\/theme-studio\.json\.[a-f0-9-]+\.tmp$/);
  expect(JSON.parse(bytes)).toMatchObject({ config });
  expect(options).toEqual({ flag: 'wx', mode: 0o600 });
  expect(state.rename).toHaveBeenCalledWith(temporary, expect.stringMatching(/src\/lib\/config\/theme-studio\.json$/));
  expect(state.unlink).toHaveBeenCalledWith(temporary);
  await expect(saveThemeStudio({ ...config, workspaceBackdrop: 'invalid' } as any)).rejects.toThrow();
  expect(state.writeFile).toHaveBeenCalledOnce();
});
it('cleans its temporary file if publishing fails', async () => {
  state.rename.mockRejectedValueOnce(new Error('rename failed'));
  await expect(saveThemeStudio(DEFAULT_THEME_STUDIO_CONFIG)).rejects.toThrow('rename failed');
  expect(state.unlink).toHaveBeenCalledOnce();
});
it('returns canSave false and blocks both production actions before reading the submitted body', async () => {
  state.dev = false;
  expect(await load(event)).toMatchObject({ canSave: false });
  const request = { formData: vi.fn() };
  for (const action of Object.values(actions))
    expect(await action!({ ...event, request })).toMatchObject({ status: 403 });
  await expect(saveThemeStudio(DEFAULT_THEME_STUDIO_CONFIG)).rejects.toThrow(/development/);
  await expect(savePublicTheme({ accent: 'blue', hue: 200, mode: 'light', sceneBackground: false })).rejects.toThrow(
    /development/
  );
  expect(request.formData).not.toHaveBeenCalled();
  expect(state.writeFile).not.toHaveBeenCalled();
});

it('updates the public palette when an active custom pack changes without changing its ID', async () => {
  const pack = { ...BUILTIN_THEME_PACKS[0], accent: 'blue' as const, hue: 133 };
  await saveThemeStudio({ ...DEFAULT_THEME_STUDIO_CONFIG, activePublicThemeId: pack.id, customPacks: [pack] });
  expect(JSON.parse(state.writeFile.mock.calls[0][1]).publicTheme).toMatchObject({
    accent: 'blue',
    hue: 133,
    sceneBackground: true
  });
});

it('rejects oversized or malformed appearance form submissions cleanly in development', async () => {
  const oversizedStudio = new Request('http://127.0.0.1:5173/workspace/appearance?/saveStudio', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: 'studioConfig=' + 'a'.repeat(300 * 1024)
  });
  expect(await actions.saveStudio!({ ...event, request: oversizedStudio } as any)).toMatchObject({ status: 413 });

  const malformedPublic = new Request('http://127.0.0.1:5173/workspace/appearance?/savePublic', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}'
  });
  expect(await actions.savePublic!({ ...event, request: malformedPublic } as any)).toMatchObject({ status: 400 });
  expect(state.writeFile).not.toHaveBeenCalled();
});
