/** Array-based reference model; entry order is oldest to newest. Expiration is checked on reads. */
export class LruModel<T> {
  private entries: { key: string; value: T; bytes: number; expires: number }[] = [];

  constructor(
    readonly maxBytes: number,
    readonly maxEntries: number,
    private ttl = Infinity
  ) {}

  get size() {
    return this.entries.length;
  }
  get bytes() {
    return this.entries.reduce((sum, entry) => sum + entry.bytes, 0);
  }
  get(key: string, now: number): T | undefined {
    const index = this.entries.findIndex((entry) => entry.key === key);
    if (index < 0) return;
    const [entry] = this.entries.splice(index, 1);
    if (now >= entry.expires) return;
    this.entries.push(entry);
    return entry.value;
  }
  set(key: string, value: T, bytes: number, now: number): boolean {
    if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > this.maxBytes || this.maxEntries < 1) return false;
    this.entries = this.entries.filter((entry) => entry.key !== key);
    while (this.entries.length >= this.maxEntries || this.bytes + bytes > this.maxBytes) this.entries.shift();
    this.entries.push({ key, value, bytes, expires: now + this.ttl });
    return true;
  }
}
