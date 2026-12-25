import { Wind } from 'lucide-react';
import type { RulesView } from '@/lib/kit/rules';

const BANDS = [
  { under: 40, label: 'Weak', color: 'var(--destructive)' },
  { under: 60, label: 'Mixed', color: 'var(--color-accent-amber)' },
  { under: 101, label: 'Strong', color: 'var(--primary)' },
];
const bandOf = (score: number) => BANDS.find((b) => score < b.under)!;
/** Length of the half circle the dial draws. */
const ARC = Math.PI * 80;

function Dial({ score }: { score: number }) {
  const { label, color } = bandOf(score);
  return (
    <div className="relative mx-auto w-full max-w-[240px]" role="img" aria-label={`Market mood ${score} of 100, ${label}`}>
      <svg viewBox="0 0 200 108" className="w-full" aria-hidden="true">
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" className="stroke-chip" strokeWidth="14" strokeLinecap="round" />
        <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke={color} strokeWidth="14" strokeLinecap="round" strokeDasharray={`${(score / 100) * ARC} ${ARC}`} />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <div className="font-mono text-4xl font-bold text-foreground">{score}</div>
        <div className="text-xs font-semibold" style={{ color }}>{label}</div>
      </div>
    </div>
  );
}

export function MoodGauge({ mood }: { mood: NonNullable<RulesView['mood']> }) {
  return (
    <section className="rounded-[18px] bg-panel p-4" aria-labelledby="mood-title">
      <h3 id="mood-title" className="flex items-center gap-2 text-base font-semibold text-foreground"><Wind className="h-4 w-4 text-primary" aria-hidden="true" />Market winds</h3>
      <p className="text-meta text-muted-foreground">Is the market behind an entry or against it? A made-up reading from the sample prices.</p>
      <div className="mt-4 grid items-center gap-4 md:grid-cols-[260px_1fr]">
        <Dial score={mood.score} />
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
          {mood.parts.map((p) => (
            <div key={p.label} className="min-w-0 rounded-xl bg-elevated p-3">
              <div className="flex items-baseline justify-between gap-2"><span className="text-[13px] font-semibold">{p.label}</span><span className="font-mono text-sm font-semibold" style={{ color: bandOf(p.score).color }}>{p.score}</span></div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-chip"><div className="h-full rounded-full" style={{ width: `${p.score}%`, background: bandOf(p.score).color }} /></div>
              <p className="mt-2 text-micro text-muted-foreground">{p.reading}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
