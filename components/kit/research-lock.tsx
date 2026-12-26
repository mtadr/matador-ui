import Link from 'next/link';
import { ChevronLeft, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FREE_RESEARCH_DAYS } from '@/lib/kit/briefing';

const PLANS = '/settings?tab=billing';

/** Stands in for the trade idea on a pick. */
export function LockedTrade({ ticker }: { ticker: string }) {
  return (
    <Link href={PLANS} className="flex min-h-10 items-center gap-2 rounded-xl bg-[rgba(192,132,252,0.08)] px-3 py-2 text-xs text-accent-purple transition-colors hover:bg-[rgba(192,132,252,0.14)]">
      <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span><span className="text-micro font-semibold uppercase tracking-wider">Trade</span> idea for {ticker} is for members</span>
    </Link>
  );
}

/** Below the picks: what a member sees on top of this page. */
export function MembersPanel() {
  return (
    <section className="flex flex-col justify-between gap-4 rounded-[18px] bg-[rgba(192,132,252,0.07)] p-5 sm:flex-row sm:items-center sm:p-6">
      <div>
        <h2 className="text-lg font-bold tracking-tight">Get the trade on every name</h2>
        <p className="mt-1 text-sm text-muted-foreground">Members see the trade idea for each pick and read the full archive.</p>
      </div>
      <Button asChild className="shrink-0"><Link href={PLANS}>See plans</Link></Button>
    </section>
  );
}

/** Empty shapes behind the lock. They hold no data. */
function GhostCards() {
  return (
    <div aria-hidden="true" className="pointer-events-none grid select-none gap-3 opacity-40 blur-sm sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="space-y-3 rounded-[18px] bg-panel p-5">
          <div className="flex justify-between"><div className="h-6 w-20 rounded-lg bg-white/15" /><div className="h-7 w-10 rounded-lg bg-[rgba(62,215,140,0.3)]" /></div>
          <div className="h-3 w-full rounded bg-white/10" />
          <div className="h-3 w-5/6 rounded bg-white/10" />
          <div className="h-9 w-full rounded-xl bg-[rgba(234,179,8,0.15)]" />
        </div>
      ))}
    </div>
  );
}

/** What a day past the free window shows. */
export function ArchiveLock({ day }: { day: string }) {
  return (
    <div className="relative">
      <GhostCards />
      <div className="absolute inset-0 flex items-start justify-center pt-8 sm:items-center sm:pt-0">
        <div className="w-full max-w-md rounded-[18px] bg-elevated p-6 text-center shadow-2xl shadow-black/50 sm:p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[rgba(192,132,252,0.12)]"><Lock className="h-5 w-5 text-accent-purple" aria-hidden="true" /></div>
          <h2 className="text-xl font-bold tracking-tight">The research archive is for members</h2>
          <p className="mb-6 mt-2 text-sm leading-relaxed text-muted-foreground">The briefing for {day} is past the free {FREE_RESEARCH_DAYS}-day window.</p>
          <Button asChild className="w-full"><Link href={PLANS}>See plans</Link></Button>
          <Link href="/research" className="mt-4 inline-flex min-h-10 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ChevronLeft className="h-3 w-3" aria-hidden="true" />Back to the latest briefing</Link>
        </div>
      </div>
    </div>
  );
}
