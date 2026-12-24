type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
type Answer = { success?: boolean; error?: unknown; strategy?: { active?: unknown } };

export type SwitchResult =
  | { kind: 'set'; active: boolean }
  | { kind: 'refused'; error: string }
  | { kind: 'unclear' };

/** Parse an answer's JSON, or null for a page that isn't JSON (a 502 page). */
async function readJson(response: Response): Promise<Answer | null> {
  try {
    const data = await response.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

export async function requestStrategyActive(fetchFn: Fetch, id: string, active: boolean): Promise<SwitchResult> {
  let response: Response;
  try {
    response = await fetchFn(`/api/strategies/${id}/toggle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active }),
    });
  } catch {
    return { kind: 'unclear' };
  }
  const data = await readJson(response);
  if (response.status >= 500 || !data) return { kind: 'unclear' };
  const stored = data.strategy?.active;
  if (data.success && typeof stored === 'boolean') return { kind: 'set', active: stored };
  if (data.success) return { kind: 'unclear' };
  return { kind: 'refused', error: String(data.error || 'The server refused the change') };
}

export async function fetchStrategyActive(fetchFn: Fetch, id: string): Promise<boolean | null> {
  try {
    const response = await fetchFn(`/api/strategies/${id}`);
    const data = await readJson(response);
    const stored = data?.strategy?.active;
    return response.ok && typeof stored === 'boolean' ? stored : null;
  } catch {
    return null;
  }
}

/** Put the switch's answer on strategy `id` in the list as it is now. */
export function withActive<T extends { id: string; active: boolean }>(list: T[], id: string, active: boolean): T[] {
  return list.map((s) => (s.id === id ? { ...s, active } : s));
}

export function withSaved<T extends { id: string; active: boolean }>(list: T[], saved: T): T[] {
  return list.map((s) => (s.id === saved.id ? { ...saved, active: s.active } : s));
}
