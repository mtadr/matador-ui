'use client';

import { useCallback, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { observer } from 'mobx-react-lite';
import { AppShell } from '@/components/kit/app-shell';
import { isActivePath } from '@/components/kit/nav';
import { useSession } from '@/components/kit/use-session';
import { ThemeProvider } from '@/components/theme-provider';
import { SidebarProvider } from '@/components/ui/sidebar';
import { Toaster } from '@/components/ui/sonner';
import { AppContext } from '@/contexts/context';
import { useDashboardDataWanted } from '@/hooks/useDashboardData';
import { ACCOUNTS_CHANGED } from '@/lib/kit/api';
import { DAY } from '@/lib/kit/clock';
import { installSampleApi, sampleBook } from '@/lib/kit/install';

// Before any screen asks for data.
installSampleApi();

/** Loads what the dashboard shows whenever it is on screen or the account in view changes. */
function useDashboardLoader(view: string | null) {
  const context = useContext(AppContext);
  const wanted = useDashboardDataWanted(context);
  useEffect(() => {
    if (!wanted || !view) return;
    const controller = new AbortController();
    const { signal } = controller;
    const range = new URLSearchParams({
      'start-at': new Date(Date.now() - 100 * DAY).toISOString(), 'end-at': new Date(Date.now() + DAY).toISOString(), mode: 'all', view: 'dashboard',
    });
    context.setIsLoadingData(true);
    Promise.all([fetch(`/api/transactions?${range}`, { signal }), fetch('/api/liquidity?time-back=1m&view=dashboard', { signal })])
      .then(([a, b]) => Promise.all([a.json(), b.json()]))
      .then(([transactions, liquidity]) => {
        context.setTransactions(transactions.data.items);
        context.setLiquidity(liquidity);
        context.setIsLoadingData(false);
      })
      .catch((err: Error) => {
        if (err.name === 'AbortError') return;
        context.setError(err.message);
        context.setIsLoadingData(false);
      });
    return () => controller.abort();
  }, [context, wanted, view]);
}

const Screens = observer(function Screens({ children }: { children: React.ReactNode }) {
  const context = useContext(AppContext);
  const [view, setView] = useState<string | null>(null);
  useDashboardLoader(view);

  const show = useCallback((target: number | 'all') => {
    const book = sampleBook();
    const account = target === 'all' ? null : book.accounts[target]?.number;
    book.scope = account ?? 'all';
    context.setIsAllAccounts(!account);
    context.setSelectedAccountIndex(account ? Number(target) : 0);
    context.setTransactions([]);
    context.setLiquidity([]);
    setView(book.scope);
  }, [context]);

  useEffect(() => {
    const listAccounts = () => context.setAccountNumbers(sampleBook().accounts.map((a) => a.number));
    listAccounts();
    context.setServerAuthenticated(true);
    context.setSwitchAccount(async (target) => show(target));
    show('all');
    window.addEventListener(ACCOUNTS_CHANGED, listAccounts);
    return () => window.removeEventListener(ACCOUNTS_CHANGED, listAccounts);
  }, [context, show]);

  // The sample data depends on today's date, so screens draw in the browser only.
  if (!view) return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Loading sample data…</div>;
  return <AppShell>{children}</AppShell>;
});

/** Sends anyone who is not signed in to the login page, which has no menu. */
function SignInGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const onLogin = isActivePath(usePathname(), '/login');
  const session = useSession();
  useEffect(() => {
    if (session === null && !onLogin) router.replace('/login');
  }, [session, onLogin, router]);
  if (onLogin) return children;
  return session ? <Screens>{children}</Screens> : null;
}

export function AppRoot({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <SidebarProvider>
        <SignInGate>{children}</SignInGate>
      </SidebarProvider>
      <Toaster />
    </ThemeProvider>
  );
}
