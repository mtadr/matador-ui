'use client';

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChartCandlestick, CreditCard, User, Waypoints, type LucideIcon } from 'lucide-react';
import { IntegrationsSection } from '@/components/integrations-section';
import { BillingTab } from '@/components/kit/settings/billing-tab';
import { ProfileTab } from '@/components/kit/settings/profile-tab';
import { TradingTab } from '@/components/kit/settings/trading-tab';
import { ScrollStrip } from '@/components/ui/scroll-strip';

const TABS: Array<{ id: string; label: string; icon: LucideIcon; Panel: () => React.ReactNode }> = [
  { id: 'profile', label: 'Personal Profile', icon: User, Panel: ProfileTab },
  { id: 'integrations', label: 'Integrations', icon: Waypoints, Panel: IntegrationsSection },
  { id: 'trading', label: 'Trading', icon: ChartCandlestick, Panel: TradingTab },
  { id: 'billing', label: 'Billing', icon: CreditCard, Panel: BillingTab },
];

function Settings() {
  const router = useRouter();
  const wanted = useSearchParams().get('tab');
  const { id: active, Panel } = TABS.find((t) => t.id === wanted) ?? TABS[0];
  return (
    <>
      <nav aria-label="Settings sections" className="mb-8">
        <ScrollStrip className="w-fit max-w-full rounded-xl bg-panel p-1" innerClassName="gap-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => router.replace(`/settings?tab=${id}`)}
              aria-current={active === id ? 'page' : undefined}
              className={`min-h-[34px] shrink-0 snap-start whitespace-nowrap rounded-[10px] px-3.5 text-[12.5px] font-semibold transition-colors max-sm:tap-target ${
                active === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span className="flex items-center gap-2"><Icon className="h-4 w-4" />{label}</span>
            </button>
          ))}
        </ScrollStrip>
      </nav>
      <Panel />
    </>
  );
}

export default function SettingsPage() {
  return (
    <div className="w-full p-4 md:pb-6">
      <h1 className="mb-4 text-4xl font-extrabold tracking-[-0.03em] text-foreground lg:text-5xl">Personal Settings</h1>
      <Suspense>
        <Settings />
      </Suspense>
    </div>
  );
}
