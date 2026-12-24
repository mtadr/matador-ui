"use client";

import { useContext, useEffect, useState } from 'react';
import { reaction } from 'mobx';
import { AppContext, type AppStore } from '@/contexts/context';

export function useDashboardData() {
  const context = useContext(AppContext);

  useEffect(() => context.retainDashboardData(), [context]);

  return {
    transactions: Array.isArray(context.transactions) ? context.transactions : [],
    liquidity: Array.isArray(context.liquidity) ? context.liquidity : [],
    isLoadingData: context.isLoadingData,
    syncPending: context.syncPending,
  };
}

/**
 * Layout side: true while any useDashboardData consumer is mounted. A MobX
 * reaction feeding React state, because the layout is not an observer.
 */
export function useDashboardDataWanted(context: AppStore): boolean {
  const [wanted, setWanted] = useState(false);

  useEffect(
    () => reaction(() => context.dashboardDataWanted, setWanted, { fireImmediately: true }),
    [context]
  );

  return wanted;
}
