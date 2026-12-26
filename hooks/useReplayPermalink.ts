"use client";

import { useCallback, useMemo, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  REPLAY_AT_PARAM,
  REPLAY_INTERVAL_PARAM,
  parseReplayAt,
  parseReplayInterval,
  parseReplayScope,
  withReplayParams,
  type ReplayInterval,
  type ReplayScope,
  type ReplayView,
} from '@/lib/replayPermalink';
import { ACCOUNT_PARAM, TRADE_PARAM } from '@/lib/activityPermalink';

export interface ReplayPermalink {
  scope: ReplayScope | null;
  open: (scope: ReplayScope) => void;
  close: () => void;
  /** Where the URL asked the player to start; read once per opening. */
  initialInterval: ReplayInterval | null;
  initialAtMinutes: number | null;
  /** The player reports its interval and parked minute here. */
  onViewChange: (view: ReplayView) => void;
}

function replaceUrl(href: string): void {
  window.history.replaceState(window.history.state, '', href);
}

/**
 * The Trade Replay's open state (lib/replayPermalink). When `urlBacked` the
 * state lives in the query string, replaced in place so the player never
 * floods history or reloads the route; otherwise it is plain local state
 * (tables that are not route-driven).
 */
export function useReplayPermalink(urlBacked: boolean): ReplayPermalink {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [localScope, setLocalScope] = useState<ReplayScope | null>(null);

  const urlScope = useMemo(
    () => (urlBacked ? parseReplayScope(searchParams) : null),
    [urlBacked, searchParams],
  );
  const scope = urlBacked ? urlScope : localScope;

  // Seeds for the player, frozen per opening: once it runs, the player owns
  // interval and playhead and only writes them back.
  const seedKey = scope ? `${scope.symbol}|${scope.contract ?? ''}` : '';
  // React's "adjust state during render" pattern, as in the replay itself.
  const [seeds, setSeeds] = useState<{ key: string; interval: ReplayInterval | null; at: number | null }>({
    key: '', interval: null, at: null,
  });
  if (urlBacked && seeds.key !== seedKey) {
    setSeeds({
      key: seedKey,
      interval: parseReplayInterval(searchParams.get(REPLAY_INTERVAL_PARAM)),
      at: parseReplayAt(searchParams.get(REPLAY_AT_PARAM)),
    });
  }

  const write = useCallback(
    (next: ReplayScope | null, view: ReplayView | null) => {
      const query = withReplayParams(new URLSearchParams(searchParams.toString()), next, view).toString();
      const href = query ? `${pathname}?${query}` : pathname;
      const current = searchParams.toString();
      if (query !== current) replaceUrl(href);
    },
    [pathname, searchParams],
  );

  const open = useCallback(
    (next: ReplayScope) => (urlBacked ? write(next, null) : setLocalScope(next)),
    [urlBacked, write],
  );
  // Closing also drops a trade link's `trade` / `account` (lib/activityPermalink):
  // the replay was that link's view, and leaving them would pop the trade's
  // detail dialog on the next refresh.
  const close = useCallback(() => {
    if (!urlBacked) return setLocalScope(null);
    const params = withReplayParams(new URLSearchParams(searchParams.toString()), null, null);
    params.delete(TRADE_PARAM);
    params.delete(ACCOUNT_PARAM);
    const query = params.toString();
    replaceUrl(query ? `${pathname}?${query}` : pathname);
  }, [urlBacked, searchParams, pathname]);
  const onViewChange = useCallback(
    (view: ReplayView) => {
      if (urlBacked && urlScope) write(urlScope, view);
    },
    [urlBacked, urlScope, write],
  );

  return {
    scope,
    open,
    close,
    initialInterval: urlBacked && seeds.key === seedKey ? seeds.interval : null,
    initialAtMinutes: urlBacked && seeds.key === seedKey ? seeds.at : null,
    onViewChange,
  };
}
