"use client";

import { useState, type ReactNode } from "react";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { ScrollStrip } from "@/components/ui/scroll-strip";
import { cn } from "@/lib/utils";
import { entryId, type BiasTone, type WatchlistEntry } from "@/app/research/research-types";
import { biasTone } from "@/app/research/research-text";
import { EntryCard } from "@/app/research/research-entry-card";

type BiasFilter = "all" | BiasTone;

const TONE_TEXT: Record<BiasTone, string> = {
    bull: "text-primary",
    bear: "text-destructive",
    neutral: "text-muted-foreground",
};

const TONE_ARROW: Record<BiasTone, string> = { bull: "▲", bear: "▼", neutral: "◆" };

const cardDomId = (e: WatchlistEntry) => `card-${e.rank}-${e.ticker}`;

/**
 * The ranked watchlist: a one-line ticker strip to scan the whole day at a
 * glance, a bias filter, then compact cards whose long-form detail stays
 * folded until asked for.
 */
export function WatchlistSection({
    entries,
    activeNarrationId,
    narrateFor,
}: {
    entries: WatchlistEntry[];
    activeNarrationId: string | null;
    narrateFor: (id: string, label: string) => ReactNode;
}) {
    const [filter, setFilter] = useState<BiasFilter>("all");
    const [open, setOpen] = useState<Set<string>>(() => new Set());

    if (entries.length === 0) return null;

    const counts = { bull: 0, bear: 0, neutral: 0 };
    for (const e of entries) counts[biasTone(e.bias)]++;
    const visible = filter === "all" ? entries : entries.filter((e) => biasTone(e.bias) === filter);

    const toggle = (id: string) =>
        setOpen((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });

    const jumpTo = (e: WatchlistEntry) => {
        if (filter !== "all" && biasTone(e.bias) !== filter) setFilter("all");
        setOpen((prev) => new Set(prev).add(entryId(e)));
        requestAnimationFrame(() =>
            document.getElementById(cardDomId(e))?.scrollIntoView({ behavior: "smooth", block: "start" }),
        );
    };

    const options = [
        { value: "all" as const, label: `All ${entries.length}`, tone: "neutral" as const },
        { value: "bull" as const, label: `Bullish ${counts.bull}`, tone: "neutral" as const },
        { value: "bear" as const, label: `Bearish ${counts.bear}`, tone: "neutral" as const },
        { value: "neutral" as const, label: `Neutral ${counts.neutral}`, tone: "neutral" as const },
    ].filter((o) => o.value === "all" || counts[o.value] > 0);

    return (
        <section className="space-y-3 sm:space-y-4">
            <div className="flex items-end justify-between gap-3 flex-wrap">
                <h2 className="text-2xl font-500 tracking-tight">Watchlist</h2>
                <SegmentedToggle options={options} value={filter} onChange={setFilter} ariaLabel="Filter by bias" />
            </div>
            <ScrollStrip className="rounded-2xl bg-panel p-1.5" role="list" aria-label="Ranked tickers">
                {entries.map((e) => (
                    <TickerPill key={entryId(e)} entry={e} onClick={() => jumpTo(e)} />
                ))}
            </ScrollStrip>
            <div className="grid gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3 items-start">
                {visible.map((entry) => {
                    const id = entryId(entry);
                    return (
                        <EntryCard
                            key={id}
                            entry={entry}
                                narrate={narrateFor(id, `Narrate ${entry.ticker}`)}
                            isActive={activeNarrationId === id}
                            open={open.has(id)}
                            onToggle={() => toggle(id)}
                        />
                    );
                })}
            </div>
        </section>
    );
}

function TickerPill({ entry, onClick }: { entry: WatchlistEntry; onClick: () => void }) {
    const tone = biasTone(entry.bias);
    return (
        <button
            type="button"
            role="listitem"
            onClick={onClick}
            title={`${entry.company} — ${entry.catalyst_type}`}
            className="shrink-0 snap-start inline-flex items-center gap-2 rounded-xl px-3 py-2 hover:bg-hover transition-colors"
        >
            <span className="text-micro font-mono text-card-sub tabular-nums">{entry.rank}</span>
            <span className="text-sm font-bold tracking-tight">{entry.ticker}</span>
            <span className={cn("text-[9px]", TONE_TEXT[tone])} aria-label={entry.bias}>
                {TONE_ARROW[tone]}
            </span>
            <span className="text-meta font-mono tabular-nums text-muted-foreground">
                {entry.alpha_score.toFixed(1)}
            </span>
        </button>
    );
}
