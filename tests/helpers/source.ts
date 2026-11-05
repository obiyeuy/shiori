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
