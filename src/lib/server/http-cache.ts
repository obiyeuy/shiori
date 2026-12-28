export function matchesEtag(request: Request, etag: string): boolean {
  return (
    request.headers
      .get('if-none-match')
      ?.split(',')
      .some((value) => value.trim() === '*' || value.trim().replace(/^W\//, '') === etag) ?? false
  );
}
