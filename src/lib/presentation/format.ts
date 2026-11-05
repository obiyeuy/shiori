const locale = 'zh-CN';
const timeZone = 'Asia/Shanghai';

/** Keep server and browser presentation independent of the machine's timezone. */
export function formatDate(value: unknown, options: Intl.DateTimeFormatOptions = {}, fallback = '暂无记录'): string {
  if (
    value === null ||
    value === undefined ||
    value === '' ||
    !(value instanceof Date || typeof value === 'string' || typeof value === 'number')
  )
    return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return fallback;
  return new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(date);
}

export function formatDateTime(
  value: unknown,
  options: Intl.DateTimeFormatOptions = {},
  fallback = '暂无记录'
): string {
  return formatDate(
    value,
    { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', ...options },
    fallback
  );
}

export function formatBytes(value: unknown): string {
  if (value === null || value === undefined || value === '' || !['string', 'number'].includes(typeof value))
    return '未知大小';
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return '未知大小';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
