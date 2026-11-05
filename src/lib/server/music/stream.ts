type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
// Limit connection/header waiting only; the audio body may take longer to download.
export async function fetchStreamResponse(
  input: RequestInfo | URL,
  init: RequestInit = {},
  headerTimeout = 15000,
  fetchImpl: FetchLike = fetch
) {
  const controller = new AbortController();
  const signal = init.signal ? AbortSignal.any([controller.signal, init.signal]) : controller.signal;
  const timer = setTimeout(
    () => controller.abort(new DOMException('Upstream response headers timed out', 'TimeoutError')),
    headerTimeout
  );
  try {
    return await fetchImpl(input, { ...init, signal });
  } finally {
    clearTimeout(timer);
  }
}
