"use client";

import { useCallback, useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ACCOUNT_PARAM, TRADE_PARAM, parseTradeParam } from '@/lib/activityPermalink';
import { REPLAY_PARAM } from '@/lib/replayPermalink';

interface AccountScope {
  accountNumbers: string[];
  selectedAccountNumber: string | undefined;
  isAllAccounts: boolean;
  switchAccount?: (target: number) => Promise<void>;
}

export interface TradePermalink {
  /** The trade to open, once the page shows the account it belongs to; else null. */
  tradeId: number | null;
  /** Drops the permalink's params so closing the trade does not reopen it on refresh. */
  clear: () => void;
}

/**
 * Reads Activity's `?trade=<id>&account=<acct>` (lib/activityPermalink). When
 * the trade's account is not the one in view it switches to it once — the
 * same switch as the account picker — and holds the trade back until the page
 * is on it, so the table never searches the wrong account's day. The
 * All-Accounts view already holds every account.
 */
export function useTradePermalink(scope: AccountScope): TradePermalink {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tradeId = parseTradeParam(searchParams.get(TRADE_PARAM));
  const account = searchParams.get(ACCOUNT_PARAM);
  const wantsAccount = tradeId !== null || searchParams.get(REPLAY_PARAM) !== null;
  const { accountNumbers, selectedAccountNumber, isAllAccounts, switchAccount } = scope;
  const index = account ? accountNumbers.indexOf(account) : -1;
  const onAccount = !account || index < 0 || isAllAccounts || selectedAccountNumber === account;
  const switched = useRef<string | null>(null);

  useEffect(() => {
    if (!wantsAccount || onAccount || !account || !switchAccount) return;
    if (switched.current === account) return;
    switched.current = account;
    void switchAccount(index);
  }, [wantsAccount, onAccount, account, index, switchAccount]);

  const clear = useCallback(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete(TRADE_PARAM);
    params.delete(ACCOUNT_PARAM);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [router, pathname, searchParams]);

  return { tradeId: onAccount ? tradeId : null, clear };
}
