'use client';

import { useContext } from 'react';
import { observer } from 'mobx-react-lite';
import { LiveHoldings } from '@/components/kit/live-holdings';
import { PaperHoldingsSection } from '@/components/paper-holdings-section';
import { TransactionModeToggle } from '@/components/transaction-mode-toggle';
import { AppContext } from '@/contexts/context';

const LENS = { all: 'All accounts', live: 'Live accounts', paper: 'Paper accounts' };

export default observer(function PortfolioPage() {
  const context = useContext(AppContext);
  const lens = context.transactionMode;
  const account = context.isAllAccounts ? null : context.accountNumbers[context.selectedAccountIndex ?? 0];
  return (
    <div className="w-full space-y-8 p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-3">
          <h1 className="text-3xl font-extrabold tracking-[-0.03em] text-foreground lg:text-4xl">Portfolio</h1>
          <p className="text-sm text-muted-foreground">{account ?? LENS[lens]}</p>
        </div>
        <TransactionModeToggle value={lens} onChange={(mode) => context.setTransactionMode(mode)} />
      </div>
      {lens !== 'paper' && <LiveHoldings />}
      {lens !== 'live' && <PaperHoldingsSection />}
    </div>
  );
});
