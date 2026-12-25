'use client';

import { useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, LogOut } from 'lucide-react';
import { observer } from 'mobx-react-lite';
import { AppContext } from '@/contexts/context';
import { useSession } from '@/components/kit/use-session';
import { useAccountBalances, type AccountBalanceEntry } from '@/hooks/useAccountBalances';
import { cn } from '@/lib/utils';
import { generateAccountColor } from '@/utils/account-utils';

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Blends the first account colors, for the view that adds every account up. */
export function allAccountsGradient(accountNumbers: string[]): string {
  const colors = accountNumbers.slice(0, 3).map((acct, i) => generateAccountColor(acct, i));
  return colors.length > 1 ? `linear-gradient(135deg, ${colors.join(', ')})` : colors[0] ?? '';
}

const PANEL = {
  right: 'fixed left-16 bottom-4 z-[100] w-64 rounded-2xl bg-popover p-1.5 shadow-xl shadow-black/40 max-h-[calc(100vh-2rem)] overflow-y-auto',
  up: 'fixed above-mobile-nav left-0 right-0 z-[100] bg-popover rounded-t-[22px] p-1.5 max-h-[70vh] overflow-y-auto',
};

function AccountRow(props: { color: string; title: React.ReactNode; value: number | null; tag?: string; active: boolean; onPick: () => void }) {
  const { color, title, value, tag, active, onPick } = props;
  return (
    <button
      type="button"
      onClick={onPick}
      className={cn('flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-hover', active && 'bg-hover')}
    >
      <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: color }} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        <span className="block text-xs tabular-nums text-muted-foreground">
          {value === null ? '—' : money.format(value)}
          {tag && (
            <span className="ml-1.5 rounded bg-[rgba(96,165,250,0.12)] px-1 py-px align-middle text-micro font-semibold uppercase tracking-[0.06em] text-accent-blue">
              {tag}
            </span>
          )}
        </span>
      </span>
      {active && <Check className="h-4 w-4 shrink-0 text-primary" />}
    </button>
  );
}

function totalOf(balances: Record<string, AccountBalanceEntry> | null): number | null {
  if (!balances) return null;
  return Object.values(balances).filter((b) => b.showOnDashboard).reduce((sum, b) => sum + (b.value ?? 0), 0);
}

export const AccountPopover = observer(function AccountPopover({ onClose, direction }: { onClose: () => void; direction: 'right' | 'up' }) {
  const context = useContext(AppContext);
  const { balances } = useAccountBalances();
  const session = useSession();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pick = (target: number | 'all') => {
    void context.switchAccount?.(target);
    onClose();
  };
  return createPortal(
    <>
      <div className={cn('fixed inset-0 z-[99]', direction === 'up' && 'bg-black/50')} onClick={onClose} />
      <div className={PANEL[direction]} role="dialog" aria-label="Switch account">
        <div className="px-3 py-2 text-xs font-semibold uppercase text-muted-foreground">Switch account</div>
        <AccountRow
          color={allAccountsGradient(context.accountNumbers)}
          title="All accounts"
          value={totalOf(balances)}
          active={context.isAllAccounts}
          onPick={() => pick('all')}
        />
        {context.accountNumbers.map((acct, i) => (
          <AccountRow
            key={acct}
            color={generateAccountColor(acct, i)}
            title={<>{balances?.[acct]?.nickname ?? acct} <span className="ml-1 font-mono text-xs font-normal text-muted-foreground">{acct}</span></>}
            value={balances?.[acct]?.value ?? null}
            tag="Paper"
            active={!context.isAllAccounts && context.selectedAccountIndex === i}
            onPick={() => pick(i)}
          />
        ))}
        <button
          type="button"
          onClick={() => void fetch('/api/auth/sign-out', { method: 'POST' })}
          className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-hover"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0">
            <span className="block font-medium">Sign out</span>
            <span className="block truncate text-xs text-muted-foreground">{session?.email}</span>
          </span>
        </button>
      </div>
    </>,
    document.body,
  );
});

/** The dot that shows which account is in view, and the button that opens the switcher. */
export function useAccountSwitcher() {
  const context = useContext(AppContext);
  const [open, setOpen] = useState(false);
  const index = context.selectedAccountIndex ?? 0;
  const color = context.isAllAccounts
    ? allAccountsGradient(context.accountNumbers)
    : generateAccountColor(context.accountNumbers[index] ?? '', index);
  return { open, setOpen, color };
}
