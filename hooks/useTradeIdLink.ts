"use client";

import { useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { ID_PARAM, parseTradeParam, tradeReplayHref } from '@/lib/activityPermalink';

interface PositionReply {
  position?: {
    'account-number'?: string | null;
    'underlying-symbol'?: string | null;
    symbol?: string | null;
    'execution-date'?: string | null;
    'open-date'?: string | null;
  };
}

export function useTradeIdLink(): void {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = parseTradeParam(searchParams.get(ID_PARAM));
  const resolving = useRef<number | null>(null);

  useEffect(() => {
    if (id === null || resolving.current === id) return;
    resolving.current = id;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/positions/${id}`);
        if (cancelled) return;
        if (!res.ok) {
          toast.error(res.status === 404 ? `Trade ${id} not found` : `Could not open trade ${id}`);
          router.replace('/activity', { scroll: false });
          return;
        }
        const { position } = (await res.json()) as PositionReply;
        const href = position && tradeReplayHref({
          positionId: id,
          accountNumber: position['account-number'] ?? null,
          underlying: position['underlying-symbol'] ?? '',
          symbol: position.symbol ?? '',
          openedAt: position['execution-date'] ?? position['open-date'] ?? null,
        });
        if (cancelled) return;
        if (!href) {
          toast.error(`Trade ${id} has no fill to replay`);
          router.replace('/activity', { scroll: false });
          return;
        }
        router.replace(href, { scroll: false });
      } catch {
        if (cancelled) return;
        toast.error(`Could not open trade ${id}`);
      }
    })();
    return () => {
      cancelled = true;
      resolving.current = null;
    };
  }, [id, router]);
}
