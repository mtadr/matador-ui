"use client";

import React, { useContext, useEffect, useMemo, useState } from 'react'
import { AppContext } from '@/contexts/context';
import { UnifiedDashboard, type DashboardBalances } from '@/components/dashboard-unified';
import { DashboardSkeleton } from '@/components/dashboard-skeleton';
import { EmptyState } from '@/components/empty-state';
import { LayoutDashboard } from "lucide-react";
import { observer } from 'mobx-react-lite';
import { useAbortableFetch } from '@/hooks/useAbortableFetch';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useAccountBalances, type AccountBalanceEntry } from '@/hooks/useAccountBalances';
import { useSessionBuyingPowerToday } from '@/hooks/useSessionBuyingPowerToday';
import { isPaperAccountNumber } from '@/lib/isPaperAccount';

function lensBalances(args: {
  selectedAccountNumber: string | undefined;
  isAllAccounts: boolean;
  realBalance: number | null;
  accountBalances: Record<string, AccountBalanceEntry> | null;
  accountBalancesLoading: boolean;
}): DashboardBalances {
  const { selectedAccountNumber, isAllAccounts, realBalance, accountBalances, accountBalancesLoading } = args;
  if (isAllAccounts) {
    // Wallets switched off the dashboard (Settings → Paper accounts) stay out
    // of the aggregate, matching the view=dashboard transaction scope.
    const paperValues = Object.values(accountBalances ?? {})
      .filter((entry) => entry.kind === 'paper' && entry.showOnDashboard)
      .map((entry) => entry.value)
      .filter((value): value is number => value != null);
    const paper = accountBalances == null
      ? (accountBalancesLoading ? undefined : null)
      : paperValues.length === 0 ? null : paperValues.reduce((sum, value) => sum + value, 0);
    return { live: null, paper, paperAccounts: paperValues.length };
  }
  if (selectedAccountNumber && isPaperAccountNumber(selectedAccountNumber)) {
    // The single-account fetch already serves this account's ledger, so it
    // stands in for the paper figure until the per-account map lands.
    const ledger = accountBalances?.[selectedAccountNumber]?.value ?? realBalance;
    return { live: null, paper: ledger ?? undefined, paperAccounts: 1 };
  }
  return { live: realBalance ?? undefined, paper: null, paperAccounts: 0 };
}

const NO_HISTORY: never[] = [];

function Dashboard() {
  const context = useContext(AppContext);
  const transactionMode = context.transactionMode;
  const setTransactionMode = (mode: 'all' | 'live' | 'paper') => context.setTransactionMode(mode);

  const accountNumbers = context.accountNumbers ?? [];
  const selectedAccountNumber = accountNumbers[context.selectedAccountIndex ?? 0];
  const isAllAccounts = context.isAllAccounts;

  const { transactions, liquidity, isLoadingData, syncPending } = useDashboardData();

  // Real-time net liq from /api/balances. Used to override the
  // historical-close based "Current Balance" KPI for first-run users
  // (whose 5-min cached liquidity history reads $0) and any time the
  // user wants to see today's actual value, not the prior-day close.
  const [realBalance, setRealBalance] = useState<number | null>(null);
  const [realBuyingPower, setRealBuyingPower] = useState<number | null>(null);
  const { abortableFetch } = useAbortableFetch();
  useEffect(() => {
    if (!selectedAccountNumber) return;
    let cancelled = false;
    const fetchBalance = async () => {
      try {
        const res = await abortableFetch(`/api/balances`, { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        const netLiq = parseFloat(data?.['net-liquidating-value'] || '0');
        if (Number.isFinite(netLiq)) setRealBalance(netLiq);
        // Options (derivative) buying power — what a new option entry can use.
        const bp = parseFloat(data?.['derivative-buying-power'] ?? '');
        setRealBuyingPower(Number.isFinite(bp) ? bp : null);
      } catch {
        // best-effort only — KPI falls back to historical close
      }
    };
    fetchBalance();
    return () => { cancelled = true; };
  }, [selectedAccountNumber, isAllAccounts, abortableFetch]);

  // Paper ledger balances, the same source the account switcher reads
  // (entries with kind "paper"). The Live lens never shows them, so the
  // per-account fan-out is skipped while it is on.
  const { balances: accountBalances, isLoading: accountBalancesLoading } =
    useAccountBalances(transactionMode !== 'live');
  // Today's peak / in-use capital for the Buying Power tile's "used / total".
  const scopeKey = selectedAccountNumber ? `${selectedAccountNumber}:${isAllAccounts}` : undefined;
  const buyingPowerUsage = useSessionBuyingPowerToday(transactionMode, scopeKey);
  const balances = useMemo(() => {
    const split = lensBalances({ selectedAccountNumber, isAllAccounts, realBalance, accountBalances, accountBalancesLoading });
    const liveBuyingPower = split.live === null ? null : realBuyingPower ?? undefined;
    return { ...split, liveBuyingPower, buyingPowerUsage };
  }, [selectedAccountNumber, isAllAccounts, realBalance, realBuyingPower, accountBalances, accountBalancesLoading, buyingPowerUsage]);

  if (isLoadingData && transactions.length === 0 && liquidity.length === 0) {
    return (
      <div className="p-4">
        <DashboardSkeleton
          statusText={
            isAllAccounts && accountNumbers.length > 1
              ? `Aggregating ${accountNumbers.length} accounts…`
              : 'Loading account data…'
          }
        />
      </div>
    );
  }

  const hasAnyData = transactions.length > 0 || liquidity.length > 0;

  return (
    <div className="p-4 space-y-6">
      {!hasAnyData && (
        <EmptyState
          icon={LayoutDashboard}
          size="sm"
          title="Welcome to your dashboard"
          description="KPIs, P&L calendar, and balance over time live here. Place a paper trade to fill this page."
          action={{ label: "Place a paper trade", href: "/trade" }}
        />
      )}
      <UnifiedDashboard
        transactions={transactions}
        liquidity={transactionMode === 'live' ? NO_HISTORY : liquidity}
        balances={balances}
        isLoading={isLoadingData}
        syncPending={syncPending}
        transactionMode={transactionMode}
        onTransactionModeChange={setTransactionMode}
      />
    </div>
  );
}

export default observer(Dashboard);
