'use client';

import { Suspense, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Activity, ChevronRight, Dog, Hash, ShieldCheck, Zap } from 'lucide-react';
import { ChannelsSection } from '@/components/channels-section';
import { RulesTab } from '@/components/kit/automation/rules-tab';
import { SignalsTab } from '@/components/kit/automation/signals-tab';
import { TradingStrategiesSection } from '@/components/trading-strategies-section';
import { ScrollStrip } from '@/components/ui/scroll-strip';
import { cn } from '@/lib/utils';

/** In the order a signal travels: made, received, matched, checked, then watched. */
const TABS = [
  { id: 'signals', label: 'Signals', role: 'Generate', icon: Activity },
  { id: 'channels', label: 'Channels', role: 'Signals in', icon: Hash },
  { id: 'strategies', label: 'Strategies', role: 'What to trade', icon: Zap },
  { id: 'checks', label: 'Entry checks', role: 'Before entry', icon: ShieldCheck },
  { id: 'watchdog', label: 'Watchdog', role: 'While open', icon: Dog },
] as const;

type Tab = (typeof TABS)[number];

function TabButton({ tab, active, onSelect }: { tab: Tab; active: boolean; onSelect: () => void }) {
  const Icon = tab.icon;
  const button = useRef<HTMLButtonElement>(null);
  // The strip scrolls on phones: bring the picked tab into view.
  useEffect(() => { if (active) button.current?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [active]);
  return (
    <button
      ref={button}
      type="button"
      role="tab"
      id={`tab-${tab.id}`}
      aria-selected={active}
      aria-controls={`tabpanel-${tab.id}`}
      onClick={onSelect}
      className={cn(
        'flex min-h-[44px] items-center gap-2.5 whitespace-nowrap rounded-[10px] py-1.5 pl-3 pr-3.5 text-left transition-colors',
        active ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex flex-col">
        <span className="text-[13px] font-semibold leading-tight">{tab.label}</span>
        <span className={cn('hidden text-[11px] font-medium leading-tight sm:block', active ? 'text-primary-foreground/70' : 'text-card-sub')}>{tab.role}</span>
      </span>
    </button>
  );
}

function Automation() {
  const router = useRouter();
  const wanted = useSearchParams().get('tab');
  const active = TABS.find((t) => t.id === wanted)?.id ?? 'signals';
  return (
    <div className="w-full space-y-8 p-4 pb-20 md:pb-6">
      <div className="space-y-2">
        <h1 className="text-4xl font-extrabold tracking-[-0.03em] text-foreground lg:text-5xl">Automation</h1>
        <p className="text-sm text-muted-foreground">Signals in, trades out, flat by the bell.</p>
      </div>
      <nav aria-label="Automation sections">
        <ScrollStrip role="tablist" className="w-fit max-w-full rounded-[14px] bg-panel p-1" innerClassName="gap-0.5">
          {TABS.map((tab, i) => (
            <div key={tab.id} role="none" className="flex shrink-0 snap-start items-center gap-0.5">
              <TabButton tab={tab} active={active === tab.id} onSelect={() => router.replace(`/automation?tab=${tab.id}`, { scroll: false })} />
              {i < TABS.length - 1 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#5c666f]" aria-hidden="true" />}
            </div>
          ))}
        </ScrollStrip>
      </nav>
      <div id={`tabpanel-${active}`} role="tabpanel" aria-labelledby={`tab-${active}`}>
        {active === 'signals' && <SignalsTab />}
        {active === 'channels' && <ChannelsSection />}
        {active === 'strategies' && <TradingStrategiesSection />}
        {active === 'checks' && <RulesTab key="checks" area="checks" />}
        {active === 'watchdog' && <RulesTab key="watchdog" area="watchdog" />}
      </div>
    </div>
  );
}

export default function AutomationPage() {
  return <Suspense fallback={<div className="p-4" />}><Automation /></Suspense>;
}
