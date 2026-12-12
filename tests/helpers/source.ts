import { readFileSync } from 'node:fs';

/**
 * Source-text assertions should survive formatting. Collapse whitespace, drop spaces around
 * punctuation and remove the optional semicolon before a closing brace that Prettier adds.
 */
export function compactSource(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/ ?([{}()[\]:;,=<>|&+?!]) ?/g, '$1')
    .replace(/;}/g, '}');
}

/** Read a project file in compact form; the encoding argument mirrors readFileSync call sites. */
export function readSource(path: string, _encoding: 'utf8' = 'utf8'): string {
  return compactSource(readFileSync(path, 'utf8'));
}

/** Files that together render the public site shell (layout, header, theme popover, footer, nav model). */
export const PUBLIC_SHELL_SOURCES = [
  'src/lib/components/public/PublicLayout.svelte',
  'src/lib/components/public/PublicHeader.svelte',
  'src/lib/components/public/PublicThemePopover.svelte',
  'src/lib/components/public/PublicFooter.svelte',
  'src/lib/content/public-nav.ts'
];

/** Files that together render the private workspace shell. */
export const WORKSPACE_SHELL_SOURCES = [
  'src/routes/workspace/+layout.svelte',
  'src/lib/components/workspace/WorkspaceSidebar.svelte',
  'src/lib/components/workspace/WorkspaceNav.svelte',
  'src/lib/components/workspace/WorkspaceThemeDialog.svelte',
  'src/lib/components/workspace/workspace-nav.ts'
];

/** Raw concatenated source of several files, for assertions that span a split component family. */
export function readRawSources(paths: string[]): string {
  return paths.map((path) => readFileSync(path, 'utf8')).join('\n');
}

/** Compact concatenated source of several files. */
export function readSources(paths: string[]): string {
  return compactSource(readRawSources(paths));
}
