import { siteIdentity } from '$lib/server/workspace/identity';
import { requireOwner } from '$lib/server/auth/require-owner';
import { readThemeStudio } from '$lib/server/workspace/themes';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async (event) => {
  requireOwner(event);
  const studio = readThemeStudio();
  return {
    siteName: siteIdentity().siteName,
    themeStudio: {
      packs: studio.packs,
      activeWorkspaceThemeId: studio.activeWorkspacePack.id,
      workspaceBackdrop: studio.config.workspaceBackdrop
    }
  };
};
