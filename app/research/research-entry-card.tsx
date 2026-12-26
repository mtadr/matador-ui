"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { LockedTrade } from "@/components/kit/research-lock";
import { cn } from "@/lib/utils";
import {
    ACTIVE_NARRATION_CLASS,
    CARD_BODY,
    CARD_HEAD,
    type BiasTone,
    type WatchlistEntry,
} from "@/app/research/research-types";
import {
    biasTone,
    firstSentence,
    formatEarnings,
    liquidityTone,
    restAfterFirstSentence,
    toNum,
} from "@/app/research/research-text";

interface EntryCardProps {
    entry: WatchlistEntry;
    narrate?: ReactNode;
    isActive?: boolean;
    open: boolean;
    onToggle: () => void;
}

export function EntryCard({ entry, narrate, isActive, open, onToggle }: EntryCardProps) {
    const expanded = open || !!isActive;
    const tone = biasTone(entry.bias);
    const thesis = firstSentence(entry.summary);
    const thesisRest = restAfterFirstSentence(entry.summary);
    const hasDetails =
        !!thesisRest || !!entry.key_points?.length || !!entry.options_signal || !!entry.risk_note;

    return (
        <Card
            id={`card-${entry.rank}-${entry.ticker}`}
            className={cn(
                "overflow-hidden flex flex-col transition-colors scroll-mt-4",
                isActive && ACTIVE_NARRATION_CLASS,
            )}
        >
            <CardHeader className={cn(CARD_HEAD, "pb-3 space-y-2")}>
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                            <span className="text-meta font-mono text-card-sub tabular-nums">
                                #{String(entry.rank).padStart(2, "0")}
                            </span>
                            <CardTitle className="text-xl font-bold tracking-tight">{entry.ticker}</CardTitle>
                            <BiasBadge tone={tone} bias={entry.bias} />
                            {narrate}
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{entry.company}</p>
                    </div>
                    <AlphaScore score={entry.alpha_score} />
                </div>
                <div className="text-[13px] font-medium text-foreground/90 leading-snug">
                    {entry.catalyst_type}
                </div>
            </CardHeader>
            <CardContent className={cn(CARD_BODY, "pt-0 flex-1 flex flex-col gap-3")}>
                <p className="text-xs text-muted-foreground leading-relaxed">
                    {thesis}
                    {expanded && thesisRest && <> {thesisRest}</>}
                </p>
                <LockedTrade ticker={entry.ticker} />
                <StatsRow entry={entry} />
                {expanded && <EntryDetails entry={entry} />}
                {hasDetails && (
                    <button
                        type="button"
                        onClick={onToggle}
                        aria-expanded={expanded}
                        className="mt-auto self-start inline-flex items-center gap-1 text-micro font-semibold text-muted-foreground hover:text-foreground transition-colors"
                    >
                        {expanded ? "Less" : "Details"}
                        {!expanded && entry.risk_note && (
                            <span className="text-destructive/80 font-normal">· risk</span>
                        )}
                        {!expanded && entry.options_signal && (
                            <span className="text-accent-amber/80 font-normal">· flow</span>
                        )}
                        <ChevronDown className={cn("h-3 w-3 transition-transform", expanded && "rotate-180")} />
                    </button>
                )}
            </CardContent>
        </Card>
    );
}

function EntryDetails({ entry }: { entry: WatchlistEntry }) {
    return (
        <div className="space-y-2.5">
            {entry.key_points && entry.key_points.length > 0 && (
                <ul className="space-y-1">
                    {entry.key_points.map((point, i) => (
                        <li key={i} className="text-[11px] text-muted-foreground/90 leading-relaxed flex gap-1.5">
                            <span className="text-muted-foreground/40 select-none">›</span>
                            <span>{point}</span>
                        </li>
                    ))}
                </ul>
            )}
            {entry.options_signal && (
                <Callout tone="amber" label="Flow">
                    {entry.options_signal}
                </Callout>
            )}
            {entry.risk_note && (
                <Callout tone="red" label="Risk">
                    {entry.risk_note}
                </Callout>
            )}
        </div>
    );
}

function Callout({ tone, label, children }: { tone: "amber" | "red"; label: string; children: ReactNode }) {
    const isAmber = tone === "amber";
    return (
        <p
            className={cn(
                "text-[11px] leading-relaxed rounded-lg px-2.5 py-1.5",
                isAmber
                    ? "text-accent-amber/90 bg-[rgba(234,179,8,0.08)]"
                    : "text-destructive/90 bg-[rgba(251,113,133,0.08)]",
            )}
        >
            <span
                className={cn(
                    "uppercase tracking-wider text-[length:var(--text-micro)] font-semibold mr-1",
                    isAmber ? "text-accent-amber/70" : "text-destructive/70",
                )}
            >
                {label}
            </span>
            {children}
        </p>
    );
}

function StatsRow({ entry }: { entry: WatchlistEntry }) {
    const stats: Array<{ label: string; value: string; tone?: string; title: string }> = [];
    if (entry.implied_move_pct != null)
        stats.push({ label: "Move", value: `±${toNum(entry.implied_move_pct).toFixed(1)}%`, title: "Implied move" });
    if (entry.iv_rank != null) stats.push({ label: "IVR", value: `${entry.iv_rank}`, title: "IV rank" });
    if (entry.relative_volume != null)
        stats.push({ label: "RVol", value: `${toNum(entry.relative_volume).toFixed(1)}×`, title: "Relative volume" });
    if (entry.short_interest_pct != null)
        stats.push({ label: "SI", value: `${toNum(entry.short_interest_pct).toFixed(1)}%`, title: "Short interest" });
    if (entry.liquidity)
        stats.push({ label: "Liq", value: entry.liquidity, tone: liquidityTone(entry.liquidity), title: "Options liquidity" });
    const earnings = formatEarnings(entry.earnings_date, entry.earnings_session);
    if (earnings) stats.push({ label: "ER", value: earnings, tone: "text-accent-amber/90", title: "Earnings" });
    if (stats.length === 0) return null;
    return (
        <div className="flex items-center gap-x-3 gap-y-1 flex-wrap">
            {stats.map((s) => (
                <div key={s.label} className="text-meta tabular-nums" title={s.title}>
                    <span className="uppercase tracking-wider text-card-sub">{s.label}</span>{" "}
                    <span className={cn("font-mono", s.tone)}>{s.value}</span>
                </div>
            ))}
        </div>
    );
}

export function AlphaScore({ score }: { score: number }) {
    const tone =
        score >= 9
            ? "text-primary"
            : score >= 7.5
              ? "text-primary/80"
              : score >= 6
                ? "text-accent-amber"
                : "text-muted-foreground";
    return (
        <div className="flex flex-col items-end shrink-0 leading-none">
            <span className={cn("text-2xl font-bold font-mono tabular-nums", tone)}>{score.toFixed(1)}</span>
            <span className="text-micro uppercase tracking-[0.15em] text-card-sub mt-1">Alpha</span>
        </div>
    );
}

function BiasBadge({ tone, bias }: { tone: BiasTone; bias: string }) {
    const variant = tone === "bull" ? "default" : tone === "bear" ? "destructive" : "secondary";
    return (
        <Badge variant={variant} className="text-micro">
            {bias}
        </Badge>
    );
}
