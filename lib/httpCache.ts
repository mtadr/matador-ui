"use client";

/**
 * Module-scoped GET/JSON cache with in-flight de-duplication, keyed by exact
 * URL.
 *
 * Two components asking for the same data at the same moment share one
 * request; a component re-mounting shortly after (route change, dialog
 * reopened, the mobile and desktop subtrees that both render a chart) is
 * served from memory.
 *
 * Deliberately built on plain `fetch`, not `useAbortableFetch`: a shared
 * request must not be cancelled because one of its subscribers unmounted.
 * Callers keep their own `cancelled` flag and simply drop the resolved value —
 * that preserves "don't set state after unmount, don't let a stale response
 * clobber a newer one" without letting one consumer abort another's data.
 */

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message?: string) {
    super(message ?? `HTTP ${status}`);
    this.name = "HttpError";
    this.status = status;
  }
}

interface CacheEntry {
  at: number;
  data: unknown;
}

const DEFAULT_TTL_MS = 60_000;
/** Enough for a page's worth of charts; evicted least-recently-stored first. */
const MAX_ENTRIES = 40;

const entries = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

function evictIfNeeded(): void {
  if (entries.size <= MAX_ENTRIES) return;
  let oldestKey: string | null = null;
  let oldestAt = Infinity;
  for (const [key, entry] of entries) {
    if (entry.at < oldestAt) {
      oldestAt = entry.at;
      oldestKey = key;
    }
  }
  if (oldestKey !== null) entries.delete(oldestKey);
}

export interface CachedGetOptions {
  /** Served from memory while the entry is younger than this. */
  ttlMs?: number;
  /** Skip the cached value, but still join an in-flight request for the same
   *  URL. Used by polling callers that want fresh data without stampeding. */
  force?: boolean;
}

/**
 * Fetch JSON, cached and de-duplicated by URL.
 *
 * Rejections are never cached — a failed request must not poison the URL for
 * the rest of the session.
 */
export function cachedGetJson<T>(url: string, opts: CachedGetOptions = {}): Promise<T> {
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;

  if (!opts.force) {
    const hit = entries.get(url);
    if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.data as T);
  }

  const pending = inflight.get(url);
  if (pending) return pending as Promise<T>;

  const request = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new HttpError(res.status);
    const data = (await res.json()) as T;
    entries.set(url, { at: Date.now(), data });
    evictIfNeeded();
    return data;
  })().finally(() => {
    inflight.delete(url);
  });

  inflight.set(url, request);
  return request as Promise<T>;
}

/** A fresh-enough cached value, or undefined. Never triggers a request. */
export function peekJson<T>(url: string, ttlMs: number = DEFAULT_TTL_MS): T | undefined {
  const hit = entries.get(url);
  if (hit && Date.now() - hit.at < ttlMs) return hit.data as T;
  return undefined;
}

/** Drop cached entries whose URL starts with `prefix` (everything when omitted). */
export function invalidateJson(prefix?: string): void {
  if (prefix === undefined) {
    entries.clear();
    return;
  }
  for (const key of [...entries.keys()]) {
    if (key.startsWith(prefix)) entries.delete(key);
  }
}
