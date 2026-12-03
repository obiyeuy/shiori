export function sourceUrl(input: string): URL {
  if (input.length > 2048 || /[\s\\\u0000-\u001f]/u.test(input)) throw new Error('请输入有效的网页链接');
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error('请输入完整的 HTTP(S) 网页链接');
  }
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port && !['80', '443'].includes(url.port))
  )
    throw new Error('仅支持不含账号密码的标准 HTTP(S) 网页链接');
  url.hash = '';
  return url;
}
export function discourseTarget(input: string): { topic: number; post: number | null } | null {
  const url = sourceUrl(input);
  if (url.hostname !== 'linux.do' && url.hostname !== 'www.linux.do') return null;
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.shift() !== 't') return null;
  if (!/^\d+$/.test(segments[0] ?? '')) segments.shift();
  if (segments.length < 1 || segments.length > 2 || segments.some((part) => !/^\d+$/.test(part))) return null;
  const topic = Number(segments[0]),
    post = segments[1] ? Number(segments[1]) : null;
  if (!Number.isSafeInteger(topic) || topic < 1 || (post !== null && (!Number.isSafeInteger(post) || post < 1)))
    throw new Error('帖子或楼层编号无效');
  return { topic, post: post && post > 1 ? post : null };
}
export function canonicalUrl(input: string): string {
  const url = sourceUrl(input);
  const target = discourseTarget(input);
  if (target) return `https://linux.do/t/topic/${target.topic}${target.post ? `/${target.post}` : ''}`;
  for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  url.hostname = url.hostname.toLowerCase();
  return url.href;
}
export function selectedPosts(input: string): number[] {
  const pieces = input.trim() ? input.trim().split(/[,，\s]+/) : [];
  const numbers = [...new Set(pieces.map(Number))].sort((a, b) => a - b);
  if (numbers.length > 100 || numbers.some((n) => !Number.isSafeInteger(n) || n < 1))
    throw new Error('楼层请填写正整数，以逗号分隔，最多 100 个');
  return numbers;
}
