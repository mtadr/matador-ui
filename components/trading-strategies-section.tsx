"use client"

import React, { useState, useEffect, useContext, useCallback } from 'react';
import Link from 'next/link';
import { TradingStrategySidebar } from '@/components/trading-strategy-sidebar';
import { useBodyScrollLock } from '@/components/full-page-view';
import { useIsMobile } from '@/hooks/use-mobile';
import { Button } from '@/components/ui/button';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { Plus, BookOpen, ChevronLeft } from 'lucide-react';
import { toast } from 'sonner';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { useStrategyTriggerOptions } from '@/hooks/useStrategyTriggerOptions';
import { AppContext } from '@/contexts/context';
import { generateAccountColor } from '@/utils/account-utils';
import { countLabel, EmptyState, ErrorState, LoadingRows, SectionHeader } from '@/components/strategies/section-ui';
import { StrategyTable } from '@/components/strategies/strategy-table';
import { groupByChannels, type StrategyView } from '@/components/strategies/strategy-model';
import { fetchStrategyActive, requestStrategyActive, withActive, withSaved } from '@/components/strategies/strategy-switch';
import { strategyChanges, toApiFormat, toComponentFormat, type StrategyFormValues } from '@/lib/strategyForm';

type StrategyFilter = 'all' | 'on' | 'off';

export function TradingStrategiesSection() {
  const [strategies, setStrategies] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openForm, setOpenForm] = useState<{ key: string; strategy?: any } | null>(null);
  // What is waiting for an answer: forms being saved, by key, and switches, by id.
  const [savingKeys, setSavingKeys] = useState<string[]>([]);
  const [togglingIds, setTogglingIds] = useState<string[]>([]);
  const [filter, setFilter] = useState<StrategyFilter>('all');
  const isMobile = useIsMobile();
  const context = useContext(AppContext);
  const { channels } = useStrategyTriggerOptions();
  const isFormOpen = openForm !== null;
  const accountColor = useCallback((account: string) => {
    const idx = context.accountNumbers.indexOf(account);
    return generateAccountColor(account, idx >= 0 ? idx : 0);
  }, [context.accountNumbers]);

  // The mobile form is a fixed inset-0 overlay; without pinning the body, iOS
  // Safari keeps scrolling the page underneath, which offsets hit-testing on
  // the overlay's bottom action bar (Save/Cancel taps land on nothing).
  // Desktop keeps the page scrollable next to the docked sidebar.
  useBodyScrollLock(isFormOpen && isMobile);

  // The docked sidebar is position: fixed, which can't overlap the document's
  // own scrollbar — so the page scrollbar runs down the sidebar's right edge as
  // a visible gutter. Hide it (scrolling still works) so the panel sits flush.
  useEffect(() => {
    if (!isFormOpen || isMobile) return;
    document.documentElement.classList.add('no-scrollbar');
    return () => document.documentElement.classList.remove('no-scrollbar');
  }, [isFormOpen, isMobile]);

  const activeCount = strategies.filter(s => s.active).length;

  const { abortableFetch } = useAbortableFetch();

  // Fetch strategies on mount
  useEffect(() => {
    fetchStrategies();
  }, []);

  const fetchStrategies = async () => {
    try {
      setIsLoading(true);
      const response = await abortableFetch('/api/strategies');
      const data = await response.json();

      if (data.success) {
        const formattedStrategies = data.strategies.map(toComponentFormat);
        setStrategies(formattedStrategies);
      } else {
        setError(data.error || 'Failed to fetch strategies');
      }
    } catch (err) {
      if (isAbortError(err)) return;
      setError((err as Error).message);
      console.error('Error fetching strategies:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreate = () => {
    const blank = { key: `new-${Date.now()}` };
    setOpenForm((open) => (open && !open.strategy ? open : blank));
  };
  const handleEdit = (strategy: any) => setOpenForm({ key: strategy.id, strategy });
  const handleCancel = () => setOpenForm(null);

  const handleToggleActive = async (strategy: StrategyView) => {
    const { id, name } = strategy;
    const wanted = !strategy.active;
    setTogglingIds((ids) => [...ids, id]);
    try {
      const result = await requestStrategyActive(fetch, id, wanted);
      if (result.kind === 'set') {
        setStrategies((list) => withActive(list, id, result.active));
      } else if (result.kind === 'refused') {
        toast.error(`${name} was not turned ${wanted ? 'on' : 'off'}`, { description: result.error });
      } else {
        await reloadAfterUnclearSwitch(id, name, wanted);
      }
    } finally {
      setTogglingIds((ids) => ids.filter((i) => i !== id));
    }
  };

  // No clear answer: the change may be stored. Show what is stored and say so.
  const reloadAfterUnclearSwitch = async (id: string, name: string, wanted: boolean) => {
    const stored = await fetchStrategyActive(fetch, id);
    if (stored !== null) setStrategies((list) => withActive(list, id, stored));
    const now = stored === null ? 'Reload the page to see whether it is on or off.' : `It is ${stored ? 'on' : 'off'} now.`;
    toast.error(`${name} may have been turned ${wanted ? 'on' : 'off'}`, {
      description: `The server did not confirm it. ${now}`,
    });
  };

  const handleSave = async (data: StrategyFormValues, opened: StrategyFormValues) => {
    if (!openForm) return;
    const { key, strategy: target } = openForm;
    const body = target ? strategyChanges(opened, data) : toApiFormat(data);
    if (Object.keys(body).length === 0) {
      // Nothing changed: no request, the form just closes.
      setOpenForm((open) => (open?.key === key ? null : open));
      return;
    }
    setSavingKeys((keys) => [...keys, key]);
    try {
      const response = await fetch(target ? `/api/strategies/${target.id}` : '/api/strategies', {
        method: target ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!target && response.status >= 500) throw new Error(result.error);

      // Another form may be open by now, so every message names the strategy.
      if (!result.success) {
        toast.error(`${data.name} was not saved`, { description: result.error });
        console.error('Failed to save strategy:', result.error);
        return; // The form stays open.
      }
      const saved = toComponentFormat(result.strategy);
      setStrategies((list) => (target ? withSaved(list, saved) : [...list, saved]));
      // Close only the form this save came from.
      setOpenForm((open) => (open?.key === key ? null : open));
    } catch (err) {
      console.error('Error saving strategy:', err);
      toast.error(`${data.name} may not be saved`, {
        description: target
          ? 'The server did not confirm it. Check the connection, then save again.'
          : 'The server did not confirm it. It may exist already: reload before you create it again.',
      });
    } finally {
      setSavingKeys((keys) => keys.filter((k) => k !== key));
    }
  };

  if (isLoading) return <LoadingRows count={5} height="h-14" />;
  if (error) return <ErrorState title="Failed to load strategies" message={error} onRetry={fetchStrategies} />;

  const webhookChannels = channels.filter((c) => c.kind !== 'account');
  const channelAccount = (code: string) => channels.find((c) => c.code === code)?.account_number ?? null;
  // A signal's own strategy is switched by its leg (Automation → Signals), never here.
  const signalCodes = new Set(channels.filter((c) => c.kind === 'signal').map((c) => c.code));
  const signalOwned = (s: StrategyView) => (s.channelMatch ?? []).some((code) => signalCodes.has(code));
  const shown = (strategies as StrategyView[]).filter((s) => filter === 'all' || (filter === 'on' ? s.active : !s.active));
  const groups = groupByChannels(shown, webhookChannels);

  return (
    <div className="w-full">
      <div className="space-y-6">
        <SectionHeader
          title="Strategies"
          count={countLabel(activeCount, strategies.length - activeCount)}
          description="What to trade when a channel's signal matches — size, contract, exits."
          actions={
            <>
              <Button asChild size="sm" variant="ghost">
                <Link href="/docs#strategies">
                  <BookOpen />
                  Docs
                </Link>
              </Button>
              <Button onClick={handleCreate} size="sm">
                <Plus />
                New strategy
              </Button>
            </>
          }
        />

        {strategies.length === 0 && !isFormOpen ? (
          <EmptyState
            title="No strategies yet"
            body="A strategy decides what to trade when one of its channels sends a signal."
            action={<Button onClick={handleCreate} size="sm" variant="secondary"><Plus />New strategy</Button>}
          />
        ) : (
          <>
            <SegmentedToggle
              ariaLabel="Show strategies"
              options={[
                { value: 'all', label: `All ${strategies.length}`, tone: 'neutral' },
                { value: 'on', label: `On ${activeCount}`, tone: 'neutral' },
                { value: 'off', label: `Off ${strategies.length - activeCount}`, tone: 'neutral' },
              ]}
              value={filter}
              onChange={setFilter}
            />
            {groups.length === 0 ? (
              <p className="px-1 text-[13px] text-card-sub">No {filter === 'on' ? 'strategies are on' : 'strategies are off'}.</p>
            ) : (
              <StrategyTable
                groups={groups}
                accountColor={accountColor}
                channelAccount={channelAccount}
                togglingIds={togglingIds}
                signalOwned={signalOwned}
                onEdit={handleEdit}
                onToggle={handleToggleActive}
              />
            )}
          </>
        )}
      </div>

      {/* Trading Strategy Form - Full Page on Mobile, Sidebar on Desktop */}
      {openForm && (
        <>
          {/* Mobile Full Page */}
          <div className="md:hidden fixed inset-0 z-50 bg-popover">
            <div className="flex flex-col h-full">
              <div className="p-3 shrink-0 bg-popover">
                <div className="flex items-center justify-between">
                  <Button
                    variant="ghost"
                    onClick={handleCancel}
                    className="h-8 px-2 flex items-center gap-1"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Back to strategies</span>
                  </Button>
                  <span className="font-semibold text-sm">
                    {openForm.strategy ? 'Edit Strategy' : 'New Strategy'}
                  </span>
                  <div className="w-20"></div>
                </div>
              </div>
              <div className="flex-1 min-h-0">
                <TradingStrategySidebar
                  key={openForm.key}
                  strategy={openForm.strategy}
                  onSave={handleSave}
                  saving={savingKeys.includes(openForm.key)}
                  onClose={handleCancel}
                  isMobilePage={true}
                />
              </div>
            </div>
          </div>

          {/* Desktop Sidebar */}
          <div className="hidden md:block">
            <TradingStrategySidebar
              key={openForm.key}
              strategy={openForm.strategy}
              onSave={handleSave}
              saving={savingKeys.includes(openForm.key)}
              onClose={handleCancel}
              isMobilePage={false}
            />
          </div>
        </>
      )}

    </div>
  );
}
