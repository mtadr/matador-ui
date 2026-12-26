"use client";

import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ClosePositionsDialog, type PendingUnderlyingClose } from '@/components/close-positions-dialog';
import { EmptyState } from '@/components/empty-state';
import { Clock, FileText, Loader2, Moon, X } from 'lucide-react';
import { toast } from 'sonner';
import { parseOptionSymbol } from '@/utils/option-utils';
import { generateAccountColor } from '@/utils/account-utils';
import { AppContext } from '@/contexts/context';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { createPollGate, formatMarkAge, paperHoldingsScope, withAccountScope } from '@/lib/paperHoldings';
import { closeUnderlyingPositions, tradeHref } from '@/utils/position-links';
import { useWorkingOrderActions } from '@/hooks/useWorkingOrderActions';
import { RestingOrderActions } from '@/components/resting-order-actions';
import { RestingOrderChart, RestingOrderChartToggle } from '@/components/resting-order-chart';
import { SpreadHoldingRow } from '@/components/spread-structure';
import type { StructureView } from '@/lib/spreadDisplay';

interface HoldingAccount {
  accountNumber: string;
  nickname: string | null;
  horizon: 'intraday' | 'swing';
  buyingPower: number | null;
}

interface Holding {
  id: number;
  'account-number': string;
  'account-nickname': string | null;
  'account-horizon': 'intraday' | 'swing';
  'instrument-type': string;
  symbol: string;
  'underlying-symbol': string;
  quantity: number;
  'average-open-price': string;
  'cost-effect': string;
  multiplier: number;
  mark: number | null;
  'mark-source': string | null;
  'mark-delayed': boolean;
  /** Seconds since the monitor's mark; null when quoted live with the read. */
  'mark-age-seconds'?: number | null;
  'cost-basis': number;
  'unrealized-pnl': number | null;
  'unrealized-pnl-pct': number | null;
  'days-held': number;
  dte: number | null;
  'expiration-date': string | null;
  breakeven: number | null;
  'stop-price': string | null;
  'take-profit-price': string | null;
  /** A whole spread rung: cost-basis = max loss, mark = exit-side net. */
  structure?: StructureView;
}

interface WorkingOrder {
  id: number;
  symbol: string;
  action: string;
  limit_price: string | number | null;
  price: string | number;
  quantity: number;
  created_at: string;
  discount_timeout_at: string | null;
  /** A resting combo open — one order for the whole spread. */
  spread?: { label: string; net_effect: 'debit' | 'credit' };
}

const REFRESH_MS = 15_000;
const WORKING_REFRESH_MS = 30_000;
/** How long a closed group takes to fade out of the list. */
const LEAVE_MS = 300;
const HOLDINGS_URL = '/api/paper-accounts/holdings';
const WORKING_URL = '/api/paper-accounts/working-orders';

const money = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;

function pnlColor(n: number | null): string {
  if (n === null || n === 0) return 'text-muted-foreground';
  return n > 0 ? 'text-primary' : 'text-destructive';
}

function SwingBadge() {
  return (
    <Badge
      variant="purple"
      className="text-micro uppercase tracking-[0.06em] px-1.5 py-0"
      title="Swing account: positions ride overnight"
    >
      <Moon className="h-2.5 w-2.5 mr-1" />
      Swing
    </Badge>
  );
}

interface PaperHoldingsSectionProps {
  /** Bumped by the parent after a close so the list refetches. */
  refreshTick?: number;
}

export const PaperHoldingsSection = observer(function PaperHoldingsSection({ refreshTick = 0 }: PaperHoldingsSectionProps) {
  const [accounts, setAccounts] = useState<HoldingAccount[]>([]);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState<string[]>([]);
  // Closed groups fading out, just before they leave the list.
  const [leaving, setLeaving] = useState<string[]>([]);
  const [chartOpen, setChartOpen] = useState<number[]>([]);
  const toggleChart = (id: number) => setChartOpen((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const [workingByAccount, setWorkingByAccount] = useState<Record<string, WorkingOrder[]>>({});
  const [pendingClose, setPendingClose] = useState<PendingUnderlyingClose | null>(null);
  const { abortableFetch } = useAbortableFetch();
  const context = useContext(AppContext);
  const allAccountNumbers = context?.accountNumbers ?? [];
  // A selected paper account reads only itself; otherwise every paper account.
  const scope = paperHoldingsScope(allAccountNumbers, context?.selectedAccountIndex, context?.isAllAccounts ?? false);
  const scopeKey = scope ?? '*';
  // Loading until the first answer (rows or an error) for the scope in view.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const isLoading = loadedFor !== scopeKey;
  const refreshRef = useRef<(withWorking: boolean) => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(true), []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const gate = createPollGate();
    let workingInFlight = false;
    let lastWorkingAt = 0;
    let lastLoadAt = 0;

    // Resting limits live across sessions on swing accounts; they must be
    // visible next to the positions they will become. Never awaited by the
    // holdings read, so the list paints without waiting on it.
    const loadWorking = async () => {
      if (workingInFlight) return;
      workingInFlight = true;
      lastWorkingAt = Date.now();
      try {
        const r = await abortableFetch(withAccountScope(WORKING_URL, scope), { credentials: 'include', signal, key: null });
        const body = await r.json().catch(() => ({}));
        if (!signal.aborted && r.ok && body.success && body.ordersByAccount && typeof body.ordersByAccount === 'object') {
          setWorkingByAccount(body.ordersByAccount);
        }
      } catch {
        // A failed order list must not blank the positions.
      } finally {
        workingInFlight = false;
      }
    };

    const load = async (force: boolean, withWorking: boolean): Promise<void> => {
      if (!gate.begin(force)) return;
      lastLoadAt = Date.now();
      try {
        const res = await abortableFetch(withAccountScope(HOLDINGS_URL, scope), { credentials: 'include', signal, key: null });
        const data = await res.json().catch(() => ({}));
        if (signal.aborted) return;
        if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
        setAccounts(data.accounts ?? []);
        setHoldings(data.holdings ?? []);
        setError(null);
        setLoadedFor(scopeKey);
        if (withWorking || Date.now() - lastWorkingAt >= WORKING_REFRESH_MS) void loadWorking();
      } catch (err) {
        if (isAbortError(err) || signal.aborted) return;
        setError((err as Error).message || 'Failed to load paper holdings');
        setLoadedFor(scopeKey);
      } finally {
        if (gate.end() && !signal.aborted) void load(true, true);
      }
    };

    const tick = () => {
      if (document.visibilityState === 'hidden') return;
      void load(false, false);
    };
    // Back from a hidden tab: refresh at once if a tick was skipped meanwhile.
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoadAt >= REFRESH_MS) tick();
    };

    refreshRef.current = (withWorking) => void load(true, withWorking);
    void load(true, true);
    const interval = setInterval(tick, REFRESH_MS);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      refreshRef.current = () => {};
    };
  }, [abortableFetch, scope, scopeKey]);

  // The parent bumps refreshTick after a close: a forced refresh, which waits
  // for (never aborts) a read already in flight.
  const firstTick = useRef(true);
  useEffect(() => {
    if (firstTick.current) {
      firstTick.current = false;
      return;
    }
    refresh();
  }, [refreshTick, refresh]);

  const orderActions = useWorkingOrderActions(refresh);

  const byAccount = useMemo(() => {
    const map = new Map<string, Map<string, Holding[]>>();
    for (const h of holdings) {
      const account = h['account-number'];
      const underlying = h['underlying-symbol'] || h.symbol;
      if (!map.has(account)) map.set(account, new Map());
      const symbols = map.get(account)!;
      if (!symbols.has(underlying)) symbols.set(underlying, []);
      symbols.get(underlying)!.push(h);
    }
    return map;
  }, [holdings]);

  const requestClose = (accountNumber: string, underlying: string) => {
    const rows = holdings.filter((h) => h['account-number'] === accountNumber && (h['underlying-symbol'] || h.symbol) === underlying);
    const account = accounts.find((a) => a.accountNumber === accountNumber);
    const restingOrders = (workingByAccount[accountNumber] ?? []).filter((o) => o.symbol.split(' ')[0] === underlying).length;
    setPendingClose({
      accountNumber,
      nickname: account?.nickname ?? null,
      underlying,
      rows: rows.map((h) => ({ key: h.id, symbol: h.symbol, quantity: h.quantity, mark: h.mark })),
      restingOrders,
    });
  };

  const closeSymbol = async (accountNumber: string, underlying: string) => {
    setPendingClose(null);
    const key = `${accountNumber}-${underlying}`;
    setClosing((prev) => [...prev, key]);
    const result = await closeUnderlyingPositions(accountNumber, underlying);
    if (result.ok) {
      toast.success(result.message);
      setLeaving((prev) => [...prev, key]);
      await new Promise((resolve) => setTimeout(resolve, LEAVE_MS));
      // Drop the rows now. The refresh below puts back any that are still open.
      setHoldings((prev) => prev.filter((h) => `${h['account-number']}-${h['underlying-symbol'] || h.symbol}` !== key));
      setLeaving((prev) => prev.filter((k) => k !== key));
    } else {
      toast.error(result.message);
    }
    setClosing((prev) => prev.filter((k) => k !== key));
    refresh();
  };

  const totals = holdings.reduce(
    (acc, h) => {
      acc.cost += h['cost-basis'];
      if (h['unrealized-pnl'] !== null) acc.pnl += h['unrealized-pnl'];
      return acc;
    },
    { cost: 0, pnl: 0 }
  );

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading paper holdings...
      </div>
    );
  }

  return (
    <section className="space-y-4" aria-label="Paper holdings">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-[-0.02em] flex items-center gap-2">
            Paper holdings
            <Badge variant="blue" className="text-micro tracking-[0.06em] px-1.5 py-0">PAPER</Badge>
          </h2>
          <p className="text-sm text-muted-foreground">
            {holdings.length} open position{holdings.length === 1 ? '' : 's'} across {accounts.length} paper account{accounts.length === 1 ? '' : 's'}
            {holdings.length > 0 && (
              <>
                {' · Cost '}
                <span className="font-mono text-foreground">{money(totals.cost)}</span>
                {' · '}
                <span className={`font-mono font-semibold ${pnlColor(totals.pnl)}`}>
                  {totals.pnl >= 0 ? '+' : ''}{money(totals.pnl)}
                </span>
              </>
            )}
          </p>
        </div>
      </div>

      {error && (
        <div className="text-sm rounded-xl bg-[rgba(251,113,133,0.10)] px-3 py-2 text-destructive">
          {error}
        </div>
      )}

      {holdings.length === 0 && !error && (
        <Card>
          <CardContent className="p-0">
            <EmptyState
              icon={FileText}
              size="md"
              variant="tape"
              tapeAccent="paper"
              title="No open paper positions"
              description="Place a paper trade on the Trade page and it shows here with its price, days held and days left."
            />
          </CardContent>
        </Card>
      )}

      {Array.from(byAccount.entries()).map(([accountNumber, bySymbol]) => {
        const account = accounts.find((a) => a.accountNumber === accountNumber);
        const rows = Array.from(bySymbol.values()).flat();
        const accountCost = rows.reduce((n, h) => n + h['cost-basis'], 0);
        const accountPnl = rows.reduce((n, h) => n + (h['unrealized-pnl'] ?? 0), 0);
        const accountIdx = allAccountNumbers.indexOf(accountNumber);
        const color = generateAccountColor(accountNumber, accountIdx >= 0 ? accountIdx : 0);
        const isSwing = account?.horizon === 'swing';

        return (
          <Card key={accountNumber} className={`rounded-[18px] ${isSwing ? 'bg-[rgba(192,132,252,0.05)]' : 'bg-[rgba(96,165,250,0.05)]'}`}>
            <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} aria-hidden="true" />
                <div className="min-w-0">
                  <CardTitle className="text-base flex items-center gap-2 flex-wrap">
                    <span className="font-mono">{accountNumber}</span>
                    {account?.nickname && <span className="font-sans text-sm text-muted-foreground">{account.nickname}</span>}
                    <Badge variant="blue" className="text-micro tracking-[0.06em] px-1.5 py-0">PAPER</Badge>
                    {isSwing && <SwingBadge />}
                  </CardTitle>
                  <CardDescription>
                    {rows.length} position{rows.length === 1 ? '' : 's'} · Cost{' '}
                    <span className="font-mono text-foreground">{money(accountCost)}</span>
                    {' · '}
                    <span className={`font-mono font-semibold ${pnlColor(accountPnl)}`}>
                      {accountPnl >= 0 ? '+' : ''}{money(accountPnl)}
                    </span>
                    {account?.buyingPower != null && (
                      <> · BP <span className="font-mono text-foreground">{money(account.buyingPower)}</span></>
                    )}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
                {Array.from(bySymbol.entries()).map(([underlying, symbolRows]) => {
                  const key = `${accountNumber}-${underlying}`;
                  const isClosing = closing.includes(key);
                  return (
                    <div
                      key={underlying}
                      aria-busy={isClosing}
                      className={`bg-elevated rounded-[14px] px-3.5 py-3 space-y-2 transition-all duration-300 motion-reduce:transition-none ${leaving.includes(key) ? 'scale-95 opacity-0' : ''}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold">{underlying}</span>
                        <Button
                          onClick={() => requestClose(accountNumber, underlying)}
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs font-semibold text-primary hover:text-primary"
                          disabled={isClosing}
                        >
                          {isClosing
                            ? <><Loader2 className="mr-1 h-3 w-3 animate-spin" />Closing…</>
                            : symbolRows.length > 1 ? `Close all ${symbolRows.length}` : 'Close'}
                        </Button>
                      </div>
                      <div className="space-y-1">
                        {symbolRows.map((h) => h.structure ? (
                          <SpreadHoldingRow
                            key={h.id}
                            view={h.structure}
                            href={tradeHref({ underlying: h['underlying-symbol'], symbol: h.symbol, isOption: false, accountNumber: h['account-number'] })}
                            extra={<span title="Calendar days since open">{h['days-held']}d held</span>}
                            onClosed={refresh}
                          />
                        ) : (
                          <HoldingRow
                            key={h.id}
                            holding={h}
                            // With several rows, "Close all" is the one way out: a close reaches every row of the symbol.
                            onClose={symbolRows.length > 1 ? undefined : () => requestClose(accountNumber, underlying)}
                            closing={isClosing}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
              {(workingByAccount[accountNumber] ?? []).length > 0 && (
                <div className="mt-4 space-y-1" aria-label="Resting orders">
                  <div className="flex items-center gap-1.5 text-micro uppercase tracking-[0.08em] text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    Resting orders
                  </div>
                  {(workingByAccount[accountNumber] ?? []).map((order) => {
                    const parsed = parseOptionSymbol(order.symbol);
                    const limit = Number(order.limit_price ?? order.price) || 0;
                    const chartable = !order.spread && parsed !== null;
                    const showChart = chartable && chartOpen.includes(order.id);
                    return (
                      <div key={order.id} className="rounded-xl bg-elevated">
                        <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                          <div className="min-w-0 flex items-center gap-x-3 gap-y-1 flex-wrap">
                            <span className="font-mono font-semibold text-foreground">
                              {order.spread ? order.spread.label : parsed ? `${parsed.main} ${Number(parsed.strike)}${parsed.optionType.charAt(0)} ${parsed.expiration}` : order.symbol}
                            </span>
                            <span className="text-muted-foreground">{order.spread ? `Spread · ${order.spread.net_effect}` : order.action}</span>
                            <span className="font-mono">{order.quantity}x @ {order.spread ? 'net ' : ''}${limit.toFixed(2)}</span>
                            {order.discount_timeout_at && (
                              <span className="text-muted-foreground" title="Cancelled automatically if unfilled by then">
                                until {new Date(order.discount_timeout_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {chartable && <RestingOrderChartToggle open={showChart} onToggle={() => toggleChart(order.id)} />}
                            <RestingOrderActions order={order} accountNumber={accountNumber} actions={orderActions} />
                          </div>
                        </div>
                        {showChart && (
                          <div className="px-2 pb-2">
                            <RestingOrderChart symbol={order.symbol} createdAt={order.created_at} limitPrice={limit} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      <ClosePositionsDialog
        pending={pendingClose}
        onCancel={() => setPendingClose(null)}
        onConfirm={(p) => closeSymbol(p.accountNumber, p.underlying)}
      />
    </section>
  );
});

function HoldingRow({ holding: h, onClose, closing }: { holding: Holding; onClose?: () => void; closing: boolean }) {
  const isOption = h['instrument-type'] === 'Equity Option';
  const parsed = isOption ? parseOptionSymbol(h.symbol) : null;
  const isShort = String(h['cost-effect']).toLowerCase() === 'credit';
  const avgOpen = Number(h['average-open-price']) || 0;
  const pnl = h['unrealized-pnl'];
  const pnlPct = h['unrealized-pnl-pct'];
  const markAge = h.mark === null ? null : formatMarkAge(h['mark-age-seconds']);
  const markTitle =
    h.mark === null
      ? 'No quote available'
      : h['mark-delayed']
        ? 'Delayed quote'
        : h['mark-source'] === 'monitor'
          ? `Position monitor's last mark${markAge ? `, ${markAge} old` : ''}`
          : `Mark from ${h['mark-source'] ?? 'feed'}`;

  const href = tradeHref({
    underlying: h['underlying-symbol'] || h.symbol,
    symbol: h.symbol,
    isOption,
    accountNumber: h['account-number'],
  });

  return (
    <div className="flex items-center justify-between gap-2">
      <Link
        href={href}
        className={`-mx-2 flex-1 min-w-0 space-y-1 rounded-lg px-2 py-2 transition hover:bg-hover ${closing ? 'pointer-events-none opacity-50' : ''}`}
        title="Open on Trade"
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          <Badge variant="secondary" className="text-micro tracking-[0.06em] px-1.5 py-0">
            {isOption ? 'OPT' : 'STK'}
          </Badge>
          <Badge variant="outline" className="text-micro tracking-[0.06em] px-1.5 py-0">
            {isShort ? 'SHORT' : 'LONG'}
          </Badge>
          {isOption && parsed && (
            <span className="text-xs text-muted-foreground">
              <span className="font-mono font-semibold text-foreground">
                {parsed.strike}{parsed.optionType.charAt(0)}
              </span>
              {!closing && <span className="ml-1 text-card-sub">{h['expiration-date'] ?? parsed.expiration}</span>}
            </span>
          )}
          {/* "Closing…" takes the place of the date and the days left, so the row never wraps or grows. */}
          {h.dte !== null && !closing && (
            <span
              className={`text-micro font-semibold uppercase tracking-[0.06em] ${h.dte <= 7 ? 'text-destructive' : 'text-muted-foreground'}`}
              title="Calendar days to expiration"
            >
              {h.dte} DTE
            </span>
          )}
          {closing && <span className="text-micro font-semibold uppercase tracking-[0.06em] text-amber-500">Closing…</span>}
        </div>
        <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-muted-foreground">
          <span className="font-mono">
            {Math.abs(h.quantity)}{isOption ? 'x' : ' sh'} @ <span className="text-foreground">${avgOpen.toFixed(2)}</span>
          </span>
          <span>
            Cost <span className="font-mono text-foreground">{money(h['cost-basis'])}</span>
          </span>
          <span title={markTitle}>
            Mark{' '}
            <span className="font-mono text-foreground">
              {h.mark === null ? '—' : `$${h.mark.toFixed(2)}`}
            </span>
            {h['mark-delayed'] && <span className="ml-0.5 opacity-60">*</span>}
            {markAge && <span className="ml-1 text-card-sub">{markAge} ago</span>}
          </span>
          <span title="Current value at the mark">
            Value{' '}
            <span className="font-mono text-foreground">
              {h.mark === null ? '—' : money(h.mark * Math.abs(h.quantity) * (h.multiplier || 1))}
            </span>
          </span>
          {pnl !== null && (
            <span className={`font-mono font-semibold ${pnlColor(pnl)}`}>
              {pnl >= 0 ? '+' : ''}{money(pnl)}
              {pnlPct !== null && ` (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%)`}
            </span>
          )}
          <span title="Calendar days since open">
            {h['days-held']}d held
          </span>
          {h.breakeven !== null && (
            <span title="Breakeven at expiry">
              BE <span className="font-mono text-foreground">${h.breakeven.toFixed(2)}</span>
            </span>
          )}
          {(h['stop-price'] || h['take-profit-price']) && (
            <span className="font-mono" title="Bracket on the position row">
              {h['stop-price'] && `SL ${Number(h['stop-price']).toFixed(2)}`}
              {h['stop-price'] && h['take-profit-price'] && ' · '}
              {h['take-profit-price'] && `TP ${Number(h['take-profit-price']).toFixed(2)}`}
            </span>
          )}
        </div>
      </Link>
      {onClose && (
        <Button
          onClick={onClose}
          size="sm"
          variant="ghost"
          className="h-10 w-10 p-0 shrink-0 text-muted-foreground hover:text-destructive"
          disabled={closing}
          title="Close this position"
          aria-label="Close this position"
        >
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
