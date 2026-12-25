import { MINUTE } from '@/lib/kit/clock';

/**
 * The sample sign-in. It shows how a magic link works, and it protects nothing:
 * the link and the session live in this browser, and no email is sent.
 */
export interface Session {
  email: string;
}

interface PendingLink extends Session {
  token: string;
  expiresAt: number;
}

/** Fired on `window` after someone signs in or out in this tab. */
export const SESSION_CHANGED = 'uikit:session-changed';

const SESSION_KEY = 'uikit.session';
const LINK_KEY = 'uikit.sign-in-link';
const LINK_LIFE = 15 * MINUTE;

/** Used where the browser blocks storage, and in the tests. */
const memory = new Map<string, string>();

function read<T>(key: string): T | null {
  let raw = memory.get(key) ?? null;
  try {
    if (typeof window !== 'undefined') raw = window.localStorage.getItem(key) ?? raw;
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  if (value === null) memory.delete(key);
  else memory.set(key, JSON.stringify(value));
  if (typeof window === 'undefined') return;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is blocked. The copy in memory lasts until the page reloads.
  }
}

const announce = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_CHANGED));
};

export const readSession = (): Session | null => read<Session>(SESSION_KEY);

/** Makes a one-time link for this address. Null when the address is not an email. */
export function requestLink(rawEmail: string, now = Date.now()): { email: string; link: string } | null {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  write(LINK_KEY, { email, token, expiresAt: now + LINK_LIFE } satisfies PendingLink);
  return { email, link: `/login?token=${token}` };
}

/** Signs in with a link's token. Each link works once. */
export function redeemLink(token: string, now = Date.now()): Session | null {
  const pending = read<PendingLink>(LINK_KEY);
  if (!pending || pending.token !== token || now > pending.expiresAt) return null;
  const session = { email: pending.email };
  write(LINK_KEY, null);
  write(SESSION_KEY, session);
  announce();
  return session;
}

export function signOut(): void {
  write(SESSION_KEY, null);
  announce();
}
