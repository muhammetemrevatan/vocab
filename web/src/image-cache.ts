import type { Word } from "./types.ts";

type ImageWord = Pick<Word, "id" | "image">;
type CachedImage = { url: string; size: number };
type PendingImage = { promise: Promise<string>; controller: AbortController };

export class PrivateImageCache {
  private cache = new Map<string, CachedImage>();
  private pending = new Map<string, PendingImage>();
  private queue: (() => void)[] = [];
  private active = 0;
  private bytes = 0;
  private generation = 0;
  private load: (word: ImageWord, signal: AbortSignal) => Promise<Blob>;
  private maxEntries: number;
  private maxBytes: number;
  private concurrency: number;

  constructor(
    load: (word: ImageWord, signal: AbortSignal) => Promise<Blob>,
    options: {
      maxEntries?: number;
      maxBytes?: number;
      concurrency?: number;
    } = {},
  ) {
    this.load = load;
    this.maxEntries = Math.max(1, options.maxEntries ?? 64);
    this.maxBytes = Math.max(1, options.maxBytes ?? 128 * 1024 * 1024);
    this.concurrency = Math.max(1, options.concurrency ?? 4);
  }
  get(word: ImageWord, owner: string): Promise<string> {
    if (!word.image) return Promise.resolve("");
    const key = JSON.stringify([owner, word.id, word.image]);
    const cached = this.cache.get(key);
    if (cached) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      return Promise.resolve(cached.url);
    }
    const pending = this.pending.get(key);
    if (pending) return pending.promise;
    const controller = new AbortController();
    const generation = this.generation;
    const entry: PendingImage = { controller, promise: Promise.resolve("") };
    entry.promise = this.schedule(async () => {
      if (generation !== this.generation || controller.signal.aborted)
        return "";
      const blob = await this.load(word, controller.signal);
      if (generation !== this.generation || controller.signal.aborted)
        return "";
      const url = URL.createObjectURL(blob);
      this.cache.set(key, { url, size: blob.size });
      this.bytes += blob.size;
      this.evict(key);
      return url;
    }).finally(() => {
      if (this.pending.get(key) === entry) this.pending.delete(key);
    });
    this.pending.set(key, entry);
    return entry.promise;
  }
  clear() {
    this.generation++;
    for (const entry of this.pending.values()) entry.controller.abort();
    this.pending.clear();
    for (const entry of this.cache.values()) URL.revokeObjectURL(entry.url);
    this.cache.clear();
    this.bytes = 0;
  }
  private evict(currentKey: string) {
    while (this.cache.size > this.maxEntries || this.bytes > this.maxBytes) {
      const oldest = this.cache.entries().next().value;
      if (!oldest || oldest[0] === currentKey) break;
      this.cache.delete(oldest[0]);
      this.bytes -= oldest[1].size;
      URL.revokeObjectURL(oldest[1].url);
    }
  }
  private schedule(task: () => Promise<string>): Promise<string> {
    return new Promise((resolve, reject) => {
      this.queue.push(() => {
        this.active++;
        task()
          .then(resolve, reject)
          .finally(() => {
            this.active--;
            this.drain();
          });
      });
      this.drain();
    });
  }
  private drain() {
    while (this.active < this.concurrency && this.queue.length)
      this.queue.shift()!();
  }
}
