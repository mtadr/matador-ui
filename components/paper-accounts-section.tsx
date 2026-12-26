"use client"

import React, { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { Check, Plus, Loader2, FileText, Banknote, Moon } from 'lucide-react';
import { toast } from 'sonner';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';

const MAX_PAPER_ACCOUNTS = 100;
const MAX_PAPER_BALANCE = 100_000;
const MAX_PAPER_DESCRIPTION = 500;

type AccountHorizon = 'intraday' | 'swing';

interface PaperAccount {
  account_number: string;
  nickname: string | null;
  is_default: boolean;
  buying_power: string | number | null;
  horizon: AccountHorizon;
  description: string | null;
  /** false = trades as usual but stays out of the dashboard's aggregates. */
  show_on_dashboard: boolean;
}

/** Amber = paper (existing); violet marks a swing account on top of that. */
function SwingBadge() {
  return (
    <Badge
      variant="purple"
      className="text-micro uppercase tracking-wide"
      title="Swing account: positions are held overnight"
    >
      <Moon className="h-2.5 w-2.5 mr-1" />
      Swing
    </Badge>
  );
}

/** Compact per-row dashboard toggle; the label doubles as the off-state cue. */
function DashboardSwitch({ account, saving, onChange }: {
  account: PaperAccount;
  saving: boolean;
  onChange: (accountNumber: string, showOnDashboard: boolean) => void;
}) {
  const id = `paper-dashboard-${account.account_number}`;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Switch
        id={id}
        checked={account.show_on_dashboard}
        onCheckedChange={(checked) => onChange(account.account_number, checked)}
        disabled={saving}
        aria-label="Show on dashboard"
      />
      <label htmlFor={id} className="cursor-pointer select-none">
        {saving ? <Loader2 className="inline h-3 w-3 animate-spin" /> : account.show_on_dashboard ? 'On dashboard' : 'Hidden from dashboard'}
      </label>
    </span>
  );
}

interface PaperTransaction {
  id: number;
  transaction_type: 'deposit' | 'withdrawal' | 'trade_open' | 'trade_close';
  amount: string | number;
  balance_after: string | number;
  position_id: number | null;
  description: string | null;
  created_at: string;
}

const formatMoney = (value: string | number | null | undefined) => {
  const num = parseFloat(String(value ?? 0));
  if (!Number.isFinite(num)) return '$0.00';
  return num.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
};

const TX_LABELS: Record<PaperTransaction['transaction_type'], string> = {
  deposit: 'Deposit',
  withdrawal: 'Withdrawal',
  trade_open: 'Trade open',
  trade_close: 'Trade close',
};

/**
 * Paper trading accounts with tracked buying power.
 * Amber accents keep paper visually distinct from live accounts.
 */
export function PaperAccountsSection() {
  const [accounts, setAccounts] = useState<PaperAccount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [settingDefault, setSettingDefault] = useState<string | null>(null);

  // Create form
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createBalance, setCreateBalance] = useState('25000');
  const [createHorizon, setCreateHorizon] = useState<AccountHorizon>('intraday');
  const [createDescription, setCreateDescription] = useState('');
  const [createShowOnDashboard, setCreateShowOnDashboard] = useState(false);
  const [dashboardSaving, setDashboardSaving] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [horizonSaving, setHorizonSaving] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState('');
  const [descriptionSaving, setDescriptionSaving] = useState(false);

  // Manage dialog (deposit / withdraw / history)
  const [managed, setManaged] = useState<PaperAccount | null>(null);
  const [txAmount, setTxAmount] = useState('');
  const [txSubmitting, setTxSubmitting] = useState(false);
  const [history, setHistory] = useState<PaperTransaction[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const { abortableFetch } = useAbortableFetch();

  // isLoading starts true and is only cleared — refetches update in place
  // without flashing the loading state (and without a sync setState in the
  // mount effect).
  const fetchAccounts = useCallback(async () => {
    try {
      const res = await abortableFetch('/api/paper-accounts');
      const data = await res.json();
      if (data.success) {
        setAccounts(data.accounts);
      }
    } catch (err) {
      if (isAbortError(err)) return;
      console.error('Failed to fetch paper accounts:', err);
    } finally {
      setIsLoading(false);
    }
  }, [abortableFetch]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  const fetchHistory = useCallback(async (accountNumber: string) => {
    setHistoryLoading(true);
    try {
      const res = await abortableFetch(`/api/paper-accounts/${accountNumber}/transactions`);
      const data = await res.json();
      if (data.success) {
        setHistory(data.transactions);
        // Refresh the balance shown in the dialog from the same response
        setManaged((prev) =>
          prev && prev.account_number === accountNumber
            ? { ...prev, buying_power: data.account.buying_power }
            : prev
        );
      }
    } catch (err) {
      if (isAbortError(err)) return;
      console.error('Failed to fetch account history:', err);
    } finally {
      setHistoryLoading(false);
    }
  }, [abortableFetch]);

  const openManage = (account: PaperAccount) => {
    setManaged(account);
    setDescriptionDraft(account.description ?? '');
    setTxAmount('');
    setHistory([]);
    fetchHistory(account.account_number);
  };

  const handleSetDefault = async (accountNumber: string) => {
    setSettingDefault(accountNumber);
    try {
      const res = await fetch('/api/settings/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountNumber }),
      });
      if (!res.ok) throw new Error('Failed to set default');
      setAccounts((prev) => prev.map((a) => ({ ...a, is_default: a.account_number === accountNumber })));
      toast.success('Default paper account updated');
    } catch {
      toast.error('Failed to update default paper account');
    } finally {
      setSettingDefault(null);
    }
  };

  const handleCreate = async () => {
    const balance = parseFloat(createBalance);
    if (!createName.trim() || !Number.isFinite(balance) || balance <= 0 || balance > MAX_PAPER_BALANCE) {
      toast.error(`Enter a name and a starting balance between $1 and $${MAX_PAPER_BALANCE.toLocaleString()}`);
      return;
    }
    setIsCreating(true);
    try {
      const res = await fetch('/api/paper-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: createName.trim(),
          startingBalance: balance,
          horizon: createHorizon,
          description: createDescription.trim() || null,
          showOnDashboard: createShowOnDashboard,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to create account');
      toast.success(`Paper account "${createName.trim()}" created`);
      setIsCreateOpen(false);
      setCreateName('');
      setCreateBalance('25000');
      setCreateHorizon('intraday');
      setCreateDescription('');
      setCreateShowOnDashboard(false);
      fetchAccounts();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setIsCreating(false);
    }
  };

  const handleDescriptionSave = async () => {
    if (!managed) return;
    const description = descriptionDraft.trim() || null;
    setDescriptionSaving(true);
    try {
      const res = await fetch(`/api/paper-accounts/${managed.account_number}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to save description');
      setManaged((prev) => (prev ? { ...prev, description } : prev));
      setAccounts((prev) =>
        prev.map((a) => (a.account_number === managed.account_number ? { ...a, description } : a))
      );
      toast.success(description ? 'Description saved' : 'Description cleared');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDescriptionSaving(false);
    }
  };

  /** Shared by the row switch and the Manage dialog's switch. */
  const handleShowOnDashboardChange = async (accountNumber: string, showOnDashboard: boolean) => {
    setDashboardSaving(accountNumber);
    try {
      const res = await fetch(`/api/paper-accounts/${accountNumber}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ showOnDashboard }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update dashboard visibility');
      const patch = (a: PaperAccount) => (a.account_number === accountNumber ? { ...a, show_on_dashboard: showOnDashboard } : a);
      setManaged((prev) => (prev ? patch(prev) : prev));
      setAccounts((prev) => prev.map(patch));
      toast.success(showOnDashboard ? 'Account shows on the dashboard' : 'Account hidden from the dashboard');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDashboardSaving(null);
    }
  };

  const handleHorizonChange = async (checked: boolean) => {
    if (!managed) return;
    const horizon: AccountHorizon = checked ? 'swing' : 'intraday';
    setHorizonSaving(true);
    try {
      const res = await fetch(`/api/paper-accounts/${managed.account_number}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ horizon }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to update horizon');
      setManaged((prev) => (prev ? { ...prev, horizon } : prev));
      setAccounts((prev) =>
        prev.map((a) => (a.account_number === managed.account_number ? { ...a, horizon } : a))
      );
      toast.success(horizon === 'swing' ? 'Account now holds positions overnight' : 'Account back to intraday');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setHorizonSaving(false);
    }
  };

  const handleTransaction = async (type: 'deposit' | 'withdrawal') => {
    if (!managed) return;
    const amount = parseFloat(txAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter an amount greater than $0');
      return;
    }
    setTxSubmitting(true);
    try {
      const res = await fetch(`/api/paper-accounts/${managed.account_number}/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, amount }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Transaction failed');
      toast.success(`${TX_LABELS[type]} of ${formatMoney(amount)} complete`);
      setTxAmount('');
      setManaged((prev) => (prev ? { ...prev, buying_power: data.balanceAfter } : prev));
      setAccounts((prev) =>
        prev.map((a) =>
          a.account_number === managed.account_number ? { ...a, buying_power: data.balanceAfter } : a
        )
      );
      fetchHistory(managed.account_number);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setTxSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-lg font-medium tracking-tight">Paper Trading Accounts</h2>
          <p className="text-sm text-muted-foreground">
            Simulated accounts with tracked buying power. Opening a trade reduces it; closing adds the
            proceeds back. Up to {MAX_PAPER_ACCOUNTS} accounts, ${MAX_PAPER_BALANCE.toLocaleString()} max each.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setIsCreateOpen(true)}
          disabled={accounts.length >= MAX_PAPER_ACCOUNTS}
        >
          <Plus className="h-3 w-3 mr-1" />
          Add
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading paper accounts...
        </div>
      ) : accounts.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4">
          No paper accounts yet. Create one to start paper trading with a tracked balance.
        </p>
      ) : (
        <div className="space-y-2">
          {accounts.map((account) => (
            <div
              key={account.account_number}
              className="px-4 py-3 text-sm rounded-2xl bg-[rgba(245,158,11,0.08)]"
            >
              <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
                <div className="h-3 w-3 rounded-full flex-shrink-0 bg-amber-500" />
                <div className="text-left flex-1 min-w-0 max-sm:basis-[calc(100%-2rem)]">
                  <div className="flex items-center gap-2 max-sm:flex-wrap">
                    <span className="font-semibold truncate">{account.nickname || 'Paper account'}</span>
                    <Badge variant="outline" className="text-micro uppercase tracking-wide text-amber-500 border-amber-500/40">
                      Paper
                    </Badge>
                    {account.horizon === 'swing' && <SwingBadge />}
                    {account.is_default && (
                      <Badge variant="outline" className="text-micro uppercase tracking-wide">
                        Default
                      </Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground font-mono">{account.account_number}</div>
                  {account.description && (
                    <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5" title={account.description}>
                      {account.description}
                    </p>
                  )}
                </div>
                <div className="text-right max-sm:ml-6 max-sm:mr-auto max-sm:text-left">
                  <div className="font-semibold font-mono">{formatMoney(account.buying_power)}</div>
                  <div className="text-xs text-muted-foreground">buying power</div>
                </div>
                <div className="flex items-center gap-1">
                  {!account.is_default && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleSetDefault(account.account_number)}
                      disabled={settingDefault !== null}
                      title="Set as default paper account"
                    >
                      {settingDefault === account.account_number ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => openManage(account)}>
                    <Banknote className="h-3 w-3 mr-1" />
                    Manage
                  </Button>
                </div>
              </div>
              <div className="mt-1.5 pl-6 text-xs text-muted-foreground">
                <DashboardSwitch
                  account={account}
                  saving={dashboardSaving === account.account_number}
                  onChange={handleShowOnDashboardChange}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Paper Account</DialogTitle>
            <DialogDescription>
              Name it anything you like and fund it up to ${MAX_PAPER_BALANCE.toLocaleString()}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="paper-name">Name</Label>
              <Input
                id="paper-name"
                placeholder="e.g. scalping-experiments"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                maxLength={100}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paper-description">Description (optional)</Label>
              <Textarea
                id="paper-description"
                placeholder="What is this account testing?"
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                maxLength={MAX_PAPER_DESCRIPTION}
                rows={2}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paper-balance">Starting balance (USD)</Label>
              <Input
                id="paper-balance"
                type="number"
                min={1}
                max={MAX_PAPER_BALANCE}
                value={createBalance}
                onChange={(e) => setCreateBalance(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Label htmlFor="paper-create-dashboard">Show on dashboard</Label>
                <p className="text-xs text-muted-foreground">
                  Off: the account trades as usual but stays out of the dashboard&apos;s totals.
                </p>
              </div>
              <Switch
                id="paper-create-dashboard"
                checked={createShowOnDashboard}
                onCheckedChange={setCreateShowOnDashboard}
                disabled={isCreating}
              />
            </div>
            <div className="space-y-2">
              <Label>Horizon</Label>
              <div className="flex gap-1 rounded-xl bg-background p-1" role="group" aria-label="Account horizon">
                {(
                  [
                    { value: 'intraday', label: 'Intraday' },
                    { value: 'swing', label: 'Swing / LEAPS' },
                  ] as { value: AccountHorizon; label: string }[]
                ).map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => setCreateHorizon(o.value)}
                    className={`flex-1 h-8 rounded-[10px] px-2 text-xs font-semibold transition-colors ${
                      createHorizon === o.value
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                {createHorizon === 'swing'
                  ? 'Positions are held overnight. Stops work during market hours only.'
                  : 'For trades you open and close the same day.'}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setIsCreateOpen(false)} disabled={isCreating}>
                Cancel
              </Button>
              <Button onClick={handleCreate} disabled={isCreating}>
                {isCreating ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin mr-1" />
                    Creating...
                  </>
                ) : (
                  'Create Account'
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Manage dialog: deposit / withdraw / history */}
      <Dialog open={managed !== null} onOpenChange={(open) => !open && setManaged(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {managed?.nickname || 'Paper account'}
              <Badge variant="outline" className="text-micro uppercase tracking-wide text-amber-500 border-amber-500/40">
                Paper
              </Badge>
              {managed?.horizon === 'swing' && <SwingBadge />}
            </DialogTitle>
            <DialogDescription className="font-mono">
              {managed?.account_number} &bull; {formatMoney(managed?.buying_power)} buying power
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 rounded-xl bg-elevated px-3 py-2">
            <Label htmlFor="paper-manage-description" className="text-sm">Description</Label>
            <Textarea
              id="paper-manage-description"
              placeholder="What is this account testing?"
              value={descriptionDraft}
              onChange={(e) => setDescriptionDraft(e.target.value)}
              maxLength={MAX_PAPER_DESCRIPTION}
              rows={3}
            />
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="outline"
                onClick={handleDescriptionSave}
                disabled={descriptionSaving || descriptionDraft.trim() === (managed?.description ?? '')}
              >
                {descriptionSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Save'}
              </Button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-elevated px-3 py-2">
            <div className="min-w-0">
              <Label htmlFor="paper-manage-dashboard" className="text-sm">Show on dashboard</Label>
              <p id="paper-manage-dashboard-help" className="text-xs text-muted-foreground">
                Counts this account in the dashboard&apos;s balances, P&amp;L and open positions. Hidden
                accounts keep trading and still show in Activity, Portfolio and when selected.
              </p>
            </div>
            <Switch
              id="paper-manage-dashboard"
              checked={managed?.show_on_dashboard ?? false}
              onCheckedChange={(checked) => managed && handleShowOnDashboardChange(managed.account_number, checked)}
              disabled={dashboardSaving !== null}
              aria-describedby="paper-manage-dashboard-help"
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-elevated px-3 py-2">
            <div className="min-w-0">
              <Label htmlFor="paper-horizon" className="text-sm">Hold positions overnight</Label>
              <p id="paper-horizon-help" className="text-xs text-muted-foreground">
                Swing / LEAPS account: positions stay open after the close.
                Can only be changed while the account has no open positions or working orders.
              </p>
            </div>
            <Switch
              id="paper-horizon"
              checked={managed?.horizon === 'swing'}
              onCheckedChange={handleHorizonChange}
              disabled={horizonSaving}
              aria-describedby="paper-horizon-help"
            />
          </div>

          <Tabs defaultValue="deposit">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="deposit">Deposit / Withdraw</TabsTrigger>
              <TabsTrigger value="history">
                <FileText className="h-3 w-3 mr-1" />
                History
              </TabsTrigger>
            </TabsList>

            <TabsContent value="deposit" className="space-y-4 pt-2">
              <div className="space-y-2">
                <Label htmlFor="tx-amount">Amount (USD)</Label>
                <Input
                  id="tx-amount"
                  type="number"
                  min={1}
                  placeholder="1000"
                  value={txAmount}
                  onChange={(e) => setTxAmount(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Deposits are capped at ${MAX_PAPER_BALANCE.toLocaleString()} total; withdrawals cannot take
                  the balance below $0.
                </p>
              </div>
              <div className="flex gap-2">
                <Button className="flex-1" onClick={() => handleTransaction('deposit')} disabled={txSubmitting}>
                  {txSubmitting ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                  Deposit
                </Button>
                <Button
                  className="flex-1"
                  variant="outline"
                  onClick={() => handleTransaction('withdrawal')}
                  disabled={txSubmitting}
                >
                  Withdraw
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="history" className="pt-2">
              {historyLoading ? (
                <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading history...
                </div>
              ) : history.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4">No transactions yet.</p>
              ) : (
                <div className="max-h-72 overflow-y-auto space-y-1">
                  {history.map((tx) => {
                    const amount = parseFloat(String(tx.amount));
                    return (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between px-3 py-2 text-xs rounded-xl bg-elevated"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold">{TX_LABELS[tx.transaction_type]}</div>
                          <div className="text-muted-foreground truncate">
                            {tx.description || (tx.position_id ? `Position #${tx.position_id}` : '')}
                          </div>
                          <div className="text-muted-foreground">
                            {new Date(tx.created_at).toLocaleString()}
                          </div>
                        </div>
                        <div className="text-right flex-shrink-0 pl-3">
                          <div className={`font-mono font-semibold ${amount >= 0 ? 'text-primary' : 'text-destructive'}`}>
                            {amount >= 0 ? '+' : ''}
                            {formatMoney(amount)}
                          </div>
                          <div className="text-muted-foreground font-mono">
                            bal {formatMoney(tx.balance_after)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </div>
  );
}
