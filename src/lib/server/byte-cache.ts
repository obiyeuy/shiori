/** An LRU with both entry and payload limits; oversized values never displace useful entries. */
export class ByteCache<T> {
  private entries = new Map<string, { value: T; bytes: number; expires: number }>();
  private used = 0;

  constructor(
    readonly maxBytes: number,
    readonly maxEntries: number,
    private ttlMs = Number.POSITIVE_INFINITY
  ) {}

  get bytes() {
    return this.used;
  }
  get size() {
    return this.entries.size;
  }
  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.delete(key);
    if (entry.expires <= Date.now()) return;
    this.entries.set(key, entry);
    this.used += entry.bytes;
    return entry.value;
  }
  set(key: string, value: T, bytes: number): boolean {
    if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > this.maxBytes || this.maxEntries < 1) return false;
    this.delete(key);
    for (const oldest of this.entries.keys()) {
      if (this.used + bytes <= this.maxBytes && this.entries.size < this.maxEntries) break;
      this.delete(oldest);
    }
    this.entries.set(key, { value, bytes, expires: Date.now() + this.ttlMs });
    this.used += bytes;
    return true;
  }
  private delete(key: string) {
    const entry = this.entries.get(key);
    if (entry) this.used -= entry.bytes;
    this.entries.delete(key);
  }
}
