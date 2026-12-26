"use client";

import React, { useRef, useContext } from 'react';
import PositionsTable from '@/components/PositionsTable';
import { AppContext } from '@/contexts/context';
import { PageSkeleton } from '@/components/page-skeleton';
import { EmptyState } from '@/components/empty-state';
import { LineChart } from 'lucide-react';
import { observer } from 'mobx-react-lite';
import { useTradePermalink } from '@/hooks/useTradePermalink';
import { useTradeIdLink } from '@/hooks/useTradeIdLink';

/**
 * Activity — the day-by-day positions log. `/activity` renders today;
 * `/activity/[date]` passes initialDate so a specific session is
 * deep-linkable (same pattern as /research/[date]). `?id=<trade>` is the
 * short permalink (hooks/useTradeIdLink). `?trade=<id>&account=`
 * opens one trade's detail on its account (lib/activityPermalink) — the
 * Signals detail page links its trades here. Order entry lives on /trade
 * (the options explorer with the inline ticket).
 */
function ActivityView({ initialDate }: { initialDate?: string }) {
  const positionsRef = useRef<import('@/components/PositionsTable').PositionsTableRef>(null);
  const context = useContext(AppContext);

  const selectedAccountIndex = context.selectedAccountIndex ?? 0;
  const selectedAccountNumber = context.accountNumbers?.[selectedAccountIndex];
  // `?id=<trade>` — the short permalink — rewrites itself to the trade's replay.
  useTradeIdLink();
  const permalink = useTradePermalink({
    accountNumbers: context.accountNumbers ?? [],
    selectedAccountNumber,
    isAllAccounts: context.isAllAccounts,
    switchAccount: context.switchAccount,
  });

  // Genuine "still authenticating" — accountNumbers hasn't been resolved yet.
  if (!context.isLoggedIn || context.accountNumbers === null || context.accountNumbers === undefined) {
    return (
      <div className="p-4 mx-auto">
        <PageSkeleton statusText="Loading activity…" />
      </div>
    );
  }

  if (!selectedAccountNumber) {
    return (
      <div className="p-4 mx-auto">
        <EmptyState
          icon={LineChart}
          size="lg"
          title="Activity"
          description="Your daily closed positions across every account, grouped by symbol with execution markers on the underlying chart. Connect a broker account to start populating this view."
          action={{ label: "Finish onboarding", href: "/onboarding" }}
        />
      </div>
    );
  }

  return (
    <div className="p-4 mx-auto">
      <div className="pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8">
        <PositionsTable
          accountId={selectedAccountNumber}
          ref={positionsRef}
          initialDate={initialDate}
          dateBasePath="/activity"
          focusTradeId={permalink.tradeId}
          onFocusClose={permalink.clear}
        />
      </div>
    </div>
  );
}

export default observer(ActivityView);
