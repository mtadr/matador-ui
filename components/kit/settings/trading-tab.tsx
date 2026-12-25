'use client';

import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { PaperAccountsSection } from '@/components/paper-accounts-section';
import { Card, CardContent } from '@/components/ui/card';
import { DEFAULT_CANDLE_STYLE, readCandleStyle, writeCandleStyle, type CandleStyle } from '@/lib/chart-style';

const STYLES: Array<{ id: CandleStyle; label: string; hint: string }> = [
  { id: 'color', label: 'Color', hint: 'Filled green / red' },
  { id: 'monochrome', label: 'Monochrome', hint: 'White candlesticks' },
];

/** One up candle and one down candle. */
function CandlePreview({ variant }: { variant: CandleStyle }) {
  const isColor = variant === 'color';
  const [up, down] = isColor ? ['#3ed78c', '#fb7185'] : ['#ffffff', '#ffffff'];
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" className="shrink-0" aria-hidden="true">
      <line x1="9" y1="3" x2="9" y2="25" stroke={up} strokeWidth="1.5" />
      <rect x="6" y="9" width="6" height="11" fill={up} stroke={up} strokeWidth="1.5" />
      <line x1="19" y1="4" x2="19" y2="24" stroke={down} strokeWidth="1.5" />
      <rect x="16" y="10" width="6" height="10" fill={isColor ? down : '#1a1b24'} stroke={down} strokeWidth="1.5" />
    </svg>
  );
}

export function TradingTab() {
  const [style, setStyle] = useState<CandleStyle>(DEFAULT_CANDLE_STYLE);
  useEffect(() => setStyle(readCandleStyle()), []);
  const pick = (next: CandleStyle) => {
    writeCandleStyle(next);
    setStyle(next);
  };
  return (
    <div className="grid max-w-2xl gap-y-6">
      <Card>
        <CardContent className="p-6"><PaperAccountsSection /></CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-4 p-6">
          <div>
            <h2 className="text-lg font-medium tracking-tight">Chart Style</h2>
            <p className="text-sm text-muted-foreground">How candles look on price charts. Saved in this browser.</p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {STYLES.map(({ id, label, hint }) => (
              <button
                key={id}
                type="button"
                onClick={() => pick(id)}
                aria-pressed={style === id}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-sm transition-all ${style === id ? 'bg-[rgba(62,215,140,0.10)]' : 'bg-elevated hover:bg-hover'}`}
              >
                <CandlePreview variant={id} />
                <span className="flex-1 text-left">
                  <span className="block font-semibold">{label}</span>
                  <span className="block text-xs text-muted-foreground">{hint}</span>
                </span>
                {style === id && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
