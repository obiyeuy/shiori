import { publicThemeScript, workspaceThemeScript } from './theme-scripts.js';

const escapeAttribute = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export const themeBootstrap = `<script>${workspaceThemeScript}<` + '/script>';

/** Public theme values travel in a data attribute so the script body keeps a stable CSP hash. */
export const publicThemeBootstrap = (theme: unknown) =>
  `<script data-public-theme="${escapeAttribute(JSON.stringify(theme))}">${publicThemeScript}<` + '/script>';
