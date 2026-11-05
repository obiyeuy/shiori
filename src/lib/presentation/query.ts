type QueryScalar = string | number | boolean | null | undefined;
export type QueryValues = Record<string, QueryScalar | readonly QueryScalar[]>;

/** Callers decide defaults; this function only encodes the supplied filters. */
export function queryHref(path: string, values: QueryValues): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== null && item !== undefined && item !== '') params.append(name, String(item));
    }
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
