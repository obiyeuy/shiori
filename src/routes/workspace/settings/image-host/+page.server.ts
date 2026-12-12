import { fail } from '@sveltejs/kit';
import { getDb } from '$lib/server/db/client';
import { runtimeConfigFromEnv } from '$lib/server/config';
import { requireOwner } from '$lib/server/auth/require-owner';
import { transaction } from '$lib/server/db/transaction';
import { requireWorkspaceSession } from '$lib/server/workspace/service';
import { audit } from '$lib/server/audit/events';
import {
  publicImageHostSettings,
  prepareImageHostSettings,
  imageHostFromStored,
  testImageHost
} from '$lib/server/media/settings';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
  requireOwner(event);
  const value = (await getDb().query("SELECT value FROM site_settings WHERE key='image-host'")).rows[0]?.value;
  return { imageHost: publicImageHostSettings(value) };
};

const update = async (event: Parameters<NonNullable<Actions[string]>>[0], test: boolean) => {
  const owner = requireOwner(event);
  const form = await event.request.formData();
  try {
    // The connection test performs slow outbound HTTP. It must run after the transaction commits:
    // holding the owner's session row lock meanwhile would block every authenticated request and
    // can drain the small connection pool for the whole site.
    const outcome = await transaction(getDb(), async (db) => {
      await requireWorkspaceSession(db, owner, true);
      const old = (await db.query(`SELECT value FROM site_settings WHERE key='image-host'${test ? '' : ' FOR UPDATE'}`))
        .rows[0]?.value;
      const value = prepareImageHostSettings(
        {
          uploadUrl: String(form.get('uploadUrl') ?? '').trim(),
          imageHost: String(form.get('imageHost') ?? '').trim(),
          albumId: Number(form.get('albumId')),
          token: String(form.get('token') ?? '').trim()
        },
        old,
        runtimeConfigFromEnv().sessionSecret
      );
      if (test) return { pendingTest: value };
      await db.query(
        "INSERT INTO site_settings(key,value) VALUES('image-host',$1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        [JSON.stringify(value)]
      );
      await audit(db, 'site.image-host.saved', { albumId: value.albumId, imageHost: value.imageHost }, owner.userId);
      return { success: '图床设置已保存；之后的图片直接上传到所选相册' };
    });
    if (!('pendingTest' in outcome)) return outcome;
    const config = imageHostFromStored(outcome.pendingTest, runtimeConfigFromEnv().sessionSecret)!;
    const album = await testImageHost(config);
    return { success: `连接成功，目标相册：${album}` };
  } catch (error) {
    const message = error instanceof Error ? error.message : '图床设置保存失败';
    // Never return submitted fields: the form contains a reusable API credential.
    return fail(400, { error: message });
  }
};

export const actions: Actions = { save: (event) => update(event, false), test: (event) => update(event, true) };
