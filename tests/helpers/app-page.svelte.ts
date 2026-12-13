// Stand-in for SvelteKit's `$app/state` page in browser tests. Components read it reactively,
// so a test can set the URL, route and data before mounting, or change them afterwards.
type PageState = {
  url: URL;
  params: Record<string, string>;
  route: { id: string | null };
  status: number;
  error: { message: string } | null;
  data: Record<string, unknown>;
  form: unknown;
  state: Record<string, unknown>;
};

const defaults = (): PageState => ({
  url: new URL('http://localhost/'),
  params: {},
  route: { id: null },
  status: 200,
  error: null,
  data: {},
  form: null,
  state: {}
});

export const page = $state<PageState>(defaults());

export function setPage(path: string, data: Record<string, unknown> = {}, routeId: string | null = null) {
  page.url = new URL(path, 'http://localhost');
  page.data = data;
  page.route = { id: routeId };
}

export function resetPage() {
  Object.assign(page, defaults());
}
