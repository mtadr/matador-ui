'use client';

import { useEffect, useState } from 'react';
import { SESSION_CHANGED, readSession, type Session } from '@/lib/kit/session';

/** Who is signed in: undefined until the browser has been asked, null when nobody is. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const update = () => setSession(readSession());
    update();
    window.addEventListener(SESSION_CHANGED, update);
    // Another tab signed in or out.
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(SESSION_CHANGED, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return session;
}
