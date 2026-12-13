import type { ComponentProps } from 'svelte';
import type PublicLayout from './PublicLayout.svelte';

type ShellProps = Omit<ComponentProps<typeof PublicLayout>, 'children'>;
type ShellIdentity = Partial<
  Pick<ShellProps, 'publicTheme' | 'siteName' | 'intro' | 'banner' | 'status' | 'socialLinks'>
>;

/**
 * Maps merged route data onto the public shell props. Shared by every route group that renders
 * `PublicLayout` so the (public) pages and search stay wired identically.
 */
export function publicShellProps(data: Record<string, unknown>, contextKind: ShellProps['contextKind']): ShellProps {
  const identity = data.identity as ShellIdentity | undefined;
  return {
    tools: data.hasTools as boolean | undefined,
    hasPublicServices: data.hasPublicServices as boolean | undefined,
    isOwner: Boolean(data.isOwner),
    privateOrigin: Boolean(data.privateOrigin),
    publicTheme: identity?.publicTheme,
    siteName: identity?.siteName,
    intro: identity?.intro,
    banner: identity?.banner,
    status: identity?.status,
    socialLinks: identity?.socialLinks,
    contextKind
  };
}
