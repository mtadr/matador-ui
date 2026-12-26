'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Landmark } from 'lucide-react';
import { BrokerMark } from '@/components/kit/onboarding/broker-mark';
import { Button } from '@/components/ui/button';
import { brokerById } from '@/lib/kit/brokers';
import { ONBOARDING_CHANGED, readOnboarding, saveOnboarding, type Onboarding } from '@/lib/kit/onboarding';

/** The connected broker on the Accounts page, or a way to connect one. */
export function BrokerStatus() {
  const [saved, setSaved] = useState<Onboarding | null>(null);
  useEffect(() => {
    const update = () => setSaved(readOnboarding());
    update();
    window.addEventListener(ONBOARDING_CHANGED, update);
    return () => window.removeEventListener(ONBOARDING_CHANGED, update);
  }, []);
  const broker = saved?.brokerId ? brokerById(saved.brokerId) : undefined;
  return (
    <section aria-label="Broker" className="flex flex-wrap items-center gap-3 rounded-[18px] bg-panel p-4">
      {broker ? <BrokerMark broker={broker} /> : <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-chip text-muted-foreground"><Landmark className="h-5 w-5" /></span>}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">{broker ? broker.name : 'No broker connected'}</p>
        <p className="text-xs text-muted-foreground">{broker ? <><span className="font-mono">{saved?.account}</span> · Sample connection</> : 'You can try the sample connection. It contacts no broker.'}</p>
      </div>
      {broker && saved && (
        <Button type="button" variant="ghost" onClick={() => saveOnboarding({ ...saved, brokerId: null, account: null })}>Disconnect</Button>
      )}
      <Button asChild variant="secondary"><Link href="/onboarding?step=broker">{broker ? 'Change broker' : 'Connect a broker'}</Link></Button>
    </section>
  );
}
