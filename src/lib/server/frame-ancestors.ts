/**
 * Let configured origins (e.g. a self-hosted dashboard) frame public pages. Owner, login and
 * private responses never call this, so they stay unframeable.
 */
export function allowFraming(response: Response, ancestors: string[]): Response {
  if (!ancestors.length) return response;
  const type = (response.headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
  if (type !== 'text/html') return response;
  const csp = response.headers.get('content-security-policy');
  if (!csp || /(?:^|;\s*)sandbox\b/i.test(csp)) return response;
  response.headers.delete('x-frame-options');
  const directive = `frame-ancestors ${ancestors.join(' ')}`;
  response.headers.set(
    'content-security-policy',
    /(?:^|;\s*)frame-ancestors\b[^;]*/i.test(csp)
      ? csp.replace(/(^|;\s*)frame-ancestors\b[^;]*/i, `$1${directive}`)
      : `${csp}; ${directive}`
  );
  return response;
}
