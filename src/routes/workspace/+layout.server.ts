import { requireOwner } from '$lib/server/auth/require-owner';
import { getDb } from '$lib/server/db/client';
import { readThemeStudio } from '$lib/server/workspace/themes';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async (event) => {
  requireOwner(event);
  const db = getDb();
  const [studio, identityRow] = await Promise.all([
    readThemeStudio(db),
    db
      .query("SELECT value->>'siteName' AS site_name FROM site_settings WHERE key='identity'")
      .then((res) => res.rows[0])
      .catch(() => null)
  ]);
  return {
    siteName:
      typeof identityRow?.site_name === 'string' && identityRow.site_name.trim() ? identityRow.site_name : '个人综合站',
    themeStudio: {
      packs: studio.packs,
      activeWorkspaceThemeId: studio.activeWorkspacePack.id,
      workspaceBackdrop: studio.config.workspaceBackdrop
    }
  };
};
