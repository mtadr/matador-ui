'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';

/** Reads `/api/<path>` and sends changes to it. A change that works reads the list again. */
export function useSample<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { abortableFetch } = useAbortableFetch();

  const load = useCallback(async () => {
    try {
      const res = await abortableFetch(`/api/${path}`, { key: 'sample' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'This did not load. Try again.');
      setData(body);
      setError(null);
    } catch (err) {
      if (!isAbortError(err)) setError((err as Error).message);
    }
  }, [abortableFetch, path]);

  useEffect(() => { void load(); }, [load]);

  /** True when the change was made. */
  const send = useCallback(async (method: string, url: string, body?: Record<string, unknown>, done?: string): Promise<boolean> => {
    const res = await fetch(`/api/${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
    const answer = await res.json();
    if (!res.ok) {
      toast.error(answer.error ?? 'That did not work. Try again.');
      return false;
    }
    if (done) toast.success(done);
    await load();
    return true;
  }, [load]);

  return { data, error, load, send };
}
