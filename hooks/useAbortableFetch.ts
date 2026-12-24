"use client";

import { useCallback, useEffect, useRef } from 'react';

/**
 * True when a rejection came from an aborted request — the component unmounted
 * (route/tab switch) or a newer request superseded this one. Callers should
 * bail out silently instead of surfacing it as an error.
 */
export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return (err as { name?: string }).name === 'AbortError';
}

export interface AbortableRequestInit extends RequestInit {
  /**
   * Requests sharing a key supersede each other: starting a new one aborts the
   * previous in-flight request under the same key. Defaults to `METHOD url`, so
   * re-fetching the same endpoint (filter change, manual refresh) cancels its
   * predecessor. Pass an explicit key to group different URLs under one slot,
   * or `null` to opt out of superseding (e.g. per-symbol fan-out).
   */
  key?: string | null;
}

function defaultKey(input: RequestInfo | URL, method?: string): string {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;
  return `${(method || 'GET').toUpperCase()} ${url}`;
}

/**
 * fetch() bound to the component's lifetime.
 *
 * Every request is aborted when the component unmounts, so navigating away
 * mid-load frees the browser's connection slots immediately and the next
 * route's requests start right away instead of queueing behind dead ones.
 *
 * Use for reads only. Mutations (order placement, settings writes) must keep
 * running after the user navigates away — call plain `fetch` for those.
 */
export function useAbortableFetch() {
  const liveRef = useRef<Set<AbortController>>(new Set());
  const keyedRef = useRef<Map<string, AbortController>>(new Map());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const live = liveRef.current;
    const keyed = keyedRef.current;
    return () => {
      mountedRef.current = false;
      for (const controller of live) controller.abort();
      live.clear();
      keyed.clear();
    };
  }, []);

  const abortableFetch = useCallback(
    async (input: RequestInfo | URL, init: AbortableRequestInit = {}): Promise<Response> => {
      const { key, signal: externalSignal, ...rest } = init;
      const controller = new AbortController();
      const slot = key === null ? null : (key ?? defaultKey(input, rest.method));

      if (slot) {
        keyedRef.current.get(slot)?.abort();
        keyedRef.current.set(slot, controller);
      }
      liveRef.current.add(controller);

      // Honour a caller-supplied signal on top of the lifetime one.
      if (externalSignal) {
        if (externalSignal.aborted) controller.abort();
        else externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
      }
      if (!mountedRef.current) controller.abort();

      try {
        return await fetch(input, { ...rest, signal: controller.signal });
      } finally {
        liveRef.current.delete(controller);
        if (slot && keyedRef.current.get(slot) === controller) keyedRef.current.delete(slot);
      }
    },
    []
  );

  /** Abort everything in flight — e.g. before starting a full reload. */
  const abortAll = useCallback(() => {
    for (const controller of liveRef.current) controller.abort();
    liveRef.current.clear();
    keyedRef.current.clear();
  }, []);

  return { abortableFetch, abortAll };
}
