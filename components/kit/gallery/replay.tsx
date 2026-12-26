'use client';

import { useMemo, useState } from 'react';
import { Specimen } from '@/components/kit/gallery/specimen';
import { PositionReplay, ReplayTradeButton } from '@/components/kit/position-replay';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { sampleBook } from '@/lib/kit/install';
import { replaySamples, type SignalPosition } from '@/lib/kit/signals';

const KINDS: { value: SignalPosition['kind']; label: string }[] = [
  { value: 'call', label: 'Call' }, { value: 'put', label: 'Put' }, { value: 'spread', label: 'Spread' }, { value: 'stock', label: 'Shares' },
];

/** The replay player, with one sample trade of each kind to pick from. */
export function Replay() {
  const samples = useMemo(() => replaySamples(sampleBook()), []);
  const [kind, setKind] = useState<SignalPosition['kind']>('call');
  const sample = samples.find((s) => s.position.kind === kind);
  return (
    <Specimen name="Trade replay" file="components/trade-replay.tsx" wide className="block space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedToggle options={KINDS} value={kind} onChange={setKind} ariaLabel="Kind of trade" />
        {sample && <ReplayTradeButton ticker={sample.ticker} position={sample.position} fullScreen />}
      </div>
      {sample && <PositionReplay key={kind} ticker={sample.ticker} position={sample.position} embedded />}
    </Specimen>
  );
}
