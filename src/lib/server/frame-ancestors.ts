/**
 * Let configured origins (e.g. a self-hosted dashboard) frame public pages. Owner, login and
 * private responses never call this, so they stay unframeable.
 */
export function allowFraming(response: Response, ancestors: string[]): Response {
  if (!ancestors.length) return response;
  response.headers.delete('x-frame-options');
  const csp = response.headers.get('content-security-policy');
  if (csp)
    response.headers.set(
      'content-security-policy',
      csp.replace(/frame-ancestors [^;]*/, `frame-ancestors ${ancestors.join(' ')}`)
    );
  return response;
}
