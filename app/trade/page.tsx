'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Wifi, ChevronLeft, Search, PanelLeft } from 'lucide-react';
import { observer } from 'mobx-react-lite';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { PriceChart } from '@/components/price-chart';
import OptionLadder, { type LadderInfo, type SelectedContract } from '@/components/option-ladder';
import { useIsMobile } from '@/hooks/use-mobile';
import { OptionQuotePanel } from './option-quote-panel';
import { QuoteOrderTicket, type TicketQuote } from '@/components/quote-order-ticket';
import { TradePositionPanel } from '@/components/trade-position-panel';
import { SpreadOrderTicket } from '@/components/spread-order-ticket';
import { initialSpreadTicket, pickSpreadStrike, ticketLegs, type SpreadTicketState } from '@/lib/spreadTicket';
import { verticalOptionType } from '@/lib/spreadPreview';
import { TradePositionsDrawer, type DrawerPick } from '@/components/trade-positions-drawer';
import { useOpenPositions } from '@/hooks/useOpenPositions';
import { accountTargetKey, targetAccount } from '@/hooks/useOrderTargets';
import { parseOptionSymbol } from '@/utils/option-utils';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { TRADE_PAGE } from '@/lib/kit/seed';

interface StreamStatus {
  enabled: boolean;
  feedConnected: boolean;
  subscribedSymbols: string[];
  lastBarTimeBySymbol: Record<string, string | null>;
}

const REFRESH_INTERVAL_MS = 30000;
const RECENTS_KEY = 'quotes:recent-symbols';
const MAX_RECENTS = 8;
const DRAWER_KEY = 'trade:positions-drawer';

function TradePage() {
  const [status, setStatus] = useState<StreamStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [recents, setRecents] = useState<string[]>([]);

  // The underlying being explored, and the contract whose stream is open.
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [selectedContract, setSelectedContract] = useState<SelectedContract | null>(null);
  // A contract opened by its own symbol (deep link) has no ladder above it.
  const [directOption, setDirectOption] = useState<string | null>(null);
  const [contractQuote, setContractQuote] = useState<{ occ: string; quote: TicketQuote } | null>(null);
  // The ladder folds away once a contract is open so its chart sits right
  // under the underlying's instead of a screen of strikes down the page.
  const [ladderCollapsed, setLadderCollapsed] = useState(false);
  // The ladder poll already carries the underlying's price; lifting it here
  // keeps the pane header streaming without a second quote request.
  const [underlyingPrice, setUnderlyingPrice] = useState<number | null>(null);
  const [ticketTarget, setTicketTarget] = useState<string | null>(null);
  // Counts row clicks, drawer and strip. It is in the tickets' keys, so
  // every row click brings a fresh ticket on that row's account: same
  // contract, another account included, and nothing typed or armed for the
  // last one stays.
  const [rowPick, setRowPick] = useState(0);
  // One read of every open position feeds the left drawer and the strip.
  const openPositions = useOpenPositions();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [spreadOn, setSpreadOn] = useState(false);
  const [spread, setSpread] = useState<SpreadTicketState>(() => initialSpreadTicket());
  const [ladderInfo, setLadderInfo] = useState<LadderInfo | null>(null);

  const openContract = useCallback((contract: SelectedContract) => {
    setSelectedContract(contract);
    setLadderCollapsed(true);
  }, []);

  const clearContract = useCallback(() => {
    setSelectedContract(null);
    setDirectOption(null);
    setContractQuote(null);
    setLadderCollapsed(false);
  }, []);

  // Render exactly ONE layout tree — CSS-only hiding (md:hidden) would keep
  // both mounted and double every chart data fetch.
  const isMobile = useIsMobile();
  // The 30s refresh dies with the page instead of trailing the next route.
  const { abortableFetch } = useAbortableFetch();

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RECENTS_KEY);
      const seen = raw ? (JSON.parse(raw) as string[]) : [];
      setRecents([...new Set([...seen, ...TRADE_PAGE.recents])].slice(0, MAX_RECENTS));
      // The drawer reopens as it was left — desktop only; on a phone it is
      // an overlay and starts closed.
      if (window.localStorage.getItem(DRAWER_KEY) !== 'closed' && window.innerWidth >= 768) setDrawerOpen(true);
    } catch {
      // Corrupt/unavailable storage just means no recents.
    }
  }, []);

  const toggleDrawer = useCallback((open: boolean) => {
    setDrawerOpen(open);
    try {
      window.localStorage.setItem(DRAWER_KEY, open ? 'open' : 'closed');
    } catch {
      // Per-viewer convenience only.
    }
  }, []);

  const openUnderlying = useCallback((raw: string) => {
    const ticker = raw.trim().toUpperCase();
    if (!/^[A-Z]{1,6}$/.test(ticker)) return;
    setSelectedSymbol(ticker);
    setSelectedContract(null);
    setDirectOption(null);
    setContractQuote(null);
    setLadderCollapsed(false);
    setUnderlyingPrice(null);
    setSpread((s) => initialSpreadTicket(s.name));
    setLadderInfo(null);
    setSearch('');
    setRecents((prev) => {
      const next = [ticker, ...prev.filter((s) => s !== ticker)].slice(0, MAX_RECENTS);
      try {
        window.localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
      } catch {
        // Non-fatal — recents are a convenience, not state of record.
      }
      return next;
    });
  }, []);

  // Opens one contract by its OCC symbol (a deep link, or a positions row
  // through pickPosition) — the ladder folds away like a strike click. The
  // quote stays: it is shown only while it is this contract's.
  const openOption = useCallback((occ: string) => {
    setSpreadOn(false);
    setSelectedContract(null);
    setDirectOption(occ);
    setLadderCollapsed(true);
  }, []);

  const pickSpreadLeg = useCallback((contract: SelectedContract) => {
    setSpread((s) => pickSpreadStrike(s, {
      strike: contract.strike, occSymbol: contract.occSymbol, type: contract.type, expiration: contract.expiration,
    }));
  }, []);

  // Turning spreads on seeds the first leg from the open contract, if any,
  // and unfolds the ladder for the second; turning them off drops the pick.
  const toggleSpread = useCallback(() => {
    if (spreadOn) {
      setSpreadOn(false);
      setSpread((s) => initialSpreadTicket(s.name));
      return;
    }
    setSpread((s) => (selectedContract ? pickSpreadStrike(initialSpreadTicket(s.name), {
      strike: selectedContract.strike,
      occSymbol: selectedContract.occSymbol,
      type: selectedContract.type,
      expiration: selectedContract.expiration,
    }) : initialSpreadTicket(s.name)));
    setSpreadOn(true);
    clearContract();
  }, [spreadOn, selectedContract, clearContract]);

  // A row in the positions drawer or the strip: its contract, on its
  // account's ticket.
  const pickPosition = useCallback((pick: DrawerPick) => {
    if (pick.underlying !== selectedSymbol) openUnderlying(pick.underlying);
    if (pick.occSymbol) openOption(pick.occSymbol);
    else if (pick.underlying === selectedSymbol) clearContract();
    setTicketTarget(accountTargetKey(pick.accountNumber));
    setRowPick((n) => n + 1);
    if (isMobile) setDrawerOpen(false);
  }, [selectedSymbol, openUnderlying, openOption, clearContract, isMobile]);

  // The URL carries the symbol and the open contract —
  // /trade?symbol=SPY&occ=SPY+++261016P00773000 — so a chain can be
  // bookmarked, shared, reopened where it was left, or deep-linked from a
  // Portfolio position (which adds &account= to preselect the ticket). Read
  // once on mount, gated so the write below cannot strip the params before
  // they have been honoured; then mirror every switch. replace, not push:
  // flipping through recents should not bury the previous page under a stack
  // of history entries the Back button has to chew through.
  const [urlSynced, setUrlSynced] = useState(false);
  useEffect(() => {
    const params = new URL(window.location.href).searchParams;
    const occ = params.get('occ');
    const fromUrl = params.get('symbol') ?? (occ ? parseOptionSymbol(occ)?.main : null);
    openUnderlying(fromUrl ?? TRADE_PAGE.symbol);
    if (occ && parseOptionSymbol(occ)) openOption(occ);
    const account = params.get('account');
    if (account) setTicketTarget(accountTargetKey(account));
    setUrlSynced(true);
  }, [openUnderlying, openOption]);

  const load = useCallback(async () => {
    try {
      const res = await abortableFetch('/api/quotes', { credentials: 'include' });
      if (res.status === 401) {
        setLoadError('Could not load the quote feed');
        return;
      }
      const body = await res.json();
      if (!res.ok) {
        setLoadError(body.error || 'Failed to load quote feed status');
        return;
      }
      setStatus(body.status);
      setLoadError(null);
    } catch (err) {
      if (isAbortError(err)) return;
      setLoadError((err as Error).message);
    }
  }, [abortableFetch]);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const isLiveSymbol = (sym: string) => status?.subscribedSymbols.includes(sym) ?? false;

  const searchBox = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        openUnderlying(search);
      }}
      className="relative"
    >
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search a symbol — SPY"
        maxLength={6}
        aria-label="Search a symbol to view its option ladder"
        className="h-9 pl-9 uppercase"
      />
    </form>
  );

  const recentChips = recents.length > 0 && (
    <div className="flex flex-wrap gap-1.5">
      {recents.map((ticker) => (
        <button
          key={ticker}
          type="button"
          onClick={() => openUnderlying(ticker)}
          className={`rounded-lg px-2 py-0.5 font-mono text-meta transition-colors ${
            selectedSymbol === ticker
              ? 'bg-[rgba(62,215,140,0.14)] text-primary'
              : 'bg-chip text-muted-foreground hover:text-foreground'
          }`}
        >
          {ticker}
        </button>
      ))}
    </div>
  );

  // --- detail -------------------------------------------------------------

  const openOcc = selectedContract?.occSymbol ?? directOption ?? null;
  const openQuote = contractQuote && contractQuote.occ === openOcc ? contractQuote.quote : null;
  // One callback per contract: its panel tags each quote with it, even one
  // that lands after the panel is gone.
  const onContractQuote = useCallback((quote: TicketQuote | null) => {
    setContractQuote(quote && openOcc ? { occ: openOcc, quote } : null);
  }, [openOcc]);

  useEffect(() => {
    if (!urlSynced) return;
    const url = new URL(window.location.href);
    const params = url.searchParams;
    if ((params.get('symbol') ?? null) === selectedSymbol && (params.get('occ') ?? null) === openOcc) return;
    if (selectedSymbol) params.set('symbol', selectedSymbol);
    else params.delete('symbol');
    // The account belongs to the deep-linked contract; drop it on a switch.
    if ((params.get('occ') ?? null) !== openOcc) params.delete('account');
    if (openOcc) params.set('occ', openOcc);
    else params.delete('occ');
    window.history.replaceState({}, '', url);
  }, [urlSynced, selectedSymbol, openOcc]);
  const contractUnderlying = useMemo(
    () => (openOcc ? (parseOptionSymbol(openOcc)?.main ?? openOcc) : null),
    [openOcc],
  );

  const detailHeader = (selectedSymbol || openOcc) && (
    <div className="flex flex-wrap items-baseline gap-2">
      <span className="text-lg font-bold">{selectedSymbol ?? contractUnderlying}</span>
      {underlyingPrice !== null && (
        <span className="font-mono text-lg text-foreground/90">${underlyingPrice.toFixed(2)}</span>
      )}
      {selectedSymbol && isLiveSymbol(selectedSymbol) && (
        <Badge className="gap-1">
          <Wifi className="h-3 w-3" /> sample feed
        </Badge>
      )}
    </div>
  );

  // A contract opened straight from the capture watchlist has no underlying
  // selected, but its OCC symbol names one — so the stock chart still anchors
  // the view.
  const underlying =
    selectedSymbol ?? (openOcc ? (parseOptionSymbol(openOcc)?.main ?? null) : null);

  const spreadLegs = useMemo(() => {
    const legs = ticketLegs(spread);
    if (legs) return legs.map((l) => ({ occSymbol: l.occSymbol, side: l.side }));
    return spread.anchor ? [{ occSymbol: spread.anchor.occSymbol, side: 'picked' as const }] : [];
  }, [spread]);
  // The ladder's listed contracts of the structure's type, for the width chips.
  const spreadListed = useMemo(() => {
    if (!ladderInfo || ladderInfo.symbol !== underlying || ladderInfo.expiration !== spread.expiration) return [];
    const type = verticalOptionType(spread.name);
    return ladderInfo.rows.flatMap((r) => (r[type] ? [{ strike: r.strike, occSymbol: r[type] as string }] : []));
  }, [ladderInfo, underlying, spread.expiration, spread.name]);
  const spreadDte = ladderInfo && ladderInfo.expiration === spread.expiration ? ladderInfo.dte : null;

  const detailBody =
    underlying || openOcc ? (
      <div className="flex flex-col gap-3 md:min-h-0 md:flex-1">
        {underlying && (
          <div className="h-[260px] overflow-hidden rounded-xl bg-elevated md:h-auto md:min-h-[180px] md:flex-1">
            <PriceChart ticker={underlying} />
          </div>
        )}
        {underlying && (
          <div className="shrink-0">
          <OptionLadder
            symbol={underlying}
            selectedOcc={openOcc}
            onSelect={spreadOn ? pickSpreadLeg : openContract}
            collapsed={ladderCollapsed}
            onToggleCollapse={() => setLadderCollapsed((c) => !c)}
            onUnderlyingPrice={setUnderlyingPrice}
            spreadLegs={spreadOn ? spreadLegs : undefined}
            spreadMode={{ active: spreadOn, onToggle: toggleSpread }}
            onLadder={setLadderInfo}
          />
          </div>
        )}
        {underlying && spreadOn && (
          <SpreadOrderTicket
            key={rowPick}
            symbol={underlying}
            state={spread}
            onStateChange={setSpread}
            listed={spreadListed}
            dte={spreadDte}
            preferredTarget={ticketTarget}
            onTargetPick={setTicketTarget}
            onFilled={openPositions.refresh}
            onExit={toggleSpread}
          />
        )}
        {underlying && (
          <TradePositionPanel
            underlying={underlying}
            allPositions={openPositions.positions}
            error={openPositions.error}
            onClosed={openPositions.refresh}
            openOcc={openOcc}
            quote={openQuote}
            ticketAccount={targetAccount(ticketTarget)}
            onPick={pickPosition}
          />
        )}
        {openOcc && (
          <>
            <QuoteOrderTicket
              key={`${openOcc}#${rowPick}`}
              occSymbol={openOcc}
              quote={openQuote}
              preferredTarget={ticketTarget}
              onTargetPick={setTicketTarget}
            />
            <div className="h-[340px] md:h-auto md:min-h-0 md:flex-1">
              <OptionQuotePanel key={openOcc} occSymbol={openOcc} onClear={clearContract} onQuote={onContractQuote} />
            </div>
          </>
        )}
      </div>
    ) : null;

  const drawerToggle = (
    <Button
      variant="ghost"
      size="sm"
      className="h-9 shrink-0 gap-1.5 px-2 text-muted-foreground hover:text-foreground"
      onClick={() => toggleDrawer(!drawerOpen)}
      aria-label={drawerOpen ? 'Hide positions' : 'Show positions'}
      aria-expanded={drawerOpen}
      title="Your open positions"
    >
      <PanelLeft className="h-4 w-4" />
      {openPositions.positions.length > 0 && (
        <span className="font-mono text-xs">{openPositions.positions.length}</span>
      )}
    </Button>
  );

  const drawer = (
    <TradePositionsDrawer
      positions={openPositions.positions}
      loaded={openPositions.loaded}
      error={openPositions.error}
      openOcc={openOcc}
      onPick={pickPosition}
      onClose={() => toggleDrawer(false)}
    />
  );

  // Nothing selected yet: put the search where the eye already is instead of
  // telling the user to go find the one in the sidebar.
  const emptyState = (
    <div className="flex flex-1 items-center justify-center p-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          openUnderlying(search);
        }}
        className="w-full max-w-md"
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search a symbol — SPY"
            maxLength={6}
            autoFocus
            aria-label="Search a symbol to browse its option chain"
            className="h-14 pl-12 pr-4 text-lg uppercase"
          />
        </div>
        {recents.length > 0 && (
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {recents.map((ticker) => (
              <button
                key={ticker}
                type="button"
                onClick={() => openUnderlying(ticker)}
                className="rounded-lg bg-chip px-2.5 py-1 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                {ticker}
              </button>
            ))}
          </div>
        )}
      </form>
    </div>
  );

  if (isMobile) {
    const hasDetail = !!(selectedSymbol || openOcc);
    return (
      <div className="relative flex h-full w-full flex-col overflow-hidden">
        {drawerOpen && (
          <>
            <button
              type="button"
              aria-label="Close positions drawer"
              className="absolute inset-0 z-40 bg-black/50"
              onClick={() => toggleDrawer(false)}
            />
            <aside className="absolute inset-y-0 left-0 z-50 w-[85vw] max-w-[320px] bg-panel pt-3">{drawer}</aside>
          </>
        )}
        {!hasDetail ? (
          <>
            <div className="px-2 pt-2">{drawerToggle}</div>
            {loadError && <p className="px-3 pt-2 text-sm text-destructive">{loadError}</p>}
            {emptyState}
          </>
        ) : (
          <div className="flex h-full flex-col overflow-hidden">
            <div className="flex h-12 shrink-0 items-center gap-2 px-2">
              <Button
                variant="ghost"
                size="sm"
                className="h-9 w-9 p-0"
                onClick={() => {
                  // Back steps out of the contract first, re-opening the
                  // chain; a second press leaves the symbol entirely.
                  if (openOcc) {
                    clearContract();
                  } else if (spreadOn) {
                    toggleSpread();
                  } else {
                    setSelectedSymbol(null);
                  }
                }}
                aria-label="Back"
              >
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <div className="min-w-0 flex-1">{detailHeader}</div>
              {drawerToggle}
            </div>
            <div className="flex flex-1 flex-col overflow-y-auto p-3">{detailBody}</div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100dvh)] w-full overflow-hidden">
      {drawerOpen && <aside className="w-[280px] shrink-0 bg-panel pt-5">{drawer}</aside>}
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {selectedSymbol || openOcc ? (
          <>
            <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 px-6 pb-3 pt-5">
              <div className="-mr-4 flex items-center">{drawerToggle}</div>
              <div className="w-[260px] shrink-0">{searchBox}</div>
              {recentChips}
              <div className="ml-auto">{detailHeader}</div>
            </div>
            {loadError && <p className="px-6 pb-2 text-sm text-destructive">{loadError}</p>}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-6">{detailBody}</div>
          </>
        ) : (
          <>
            <div className="px-6 pt-5">{drawerToggle}</div>
            {loadError && <p className="px-6 pt-4 text-sm text-destructive">{loadError}</p>}
            {emptyState}
          </>
        )}
      </section>
    </div>
  );
}

export default observer(TradePage);
