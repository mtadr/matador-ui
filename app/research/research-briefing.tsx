"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, AlertTriangle, ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
    ACTIVE_NARRATION_CLASS,
    CARD_BODY,
    CARD_HEAD,
    EVENTS_ID,
    GEO_ID,
    RISK_ID,
    THEMES_ID,
    type DailyWatchlistRow,
    type MarketLevels,
    type RiskFlag,
    type Severity,
    type WatchlistBriefing,
} from "@/app/research/research-types";
import {
    firstSentence,
    formatTimestamp,
    parseRiskFlag,
    parseSectorRotation,
    restAfterFirstSentence,
    splitEvent,
    splitHeadline,
    splitLevel,
    type RotationChip,
} from "@/app/research/research-text";

/* ───────────────────────── Market context ───────────────────────── */

export function MarketContextCard({
    row,
    narrate,
    isActive,
}: {
    row: DailyWatchlistRow;
    narrate: ReactNode;
    isActive: boolean;
}) {
    const [open, setOpen] = useState(false);
    const briefing = row.briefing;
    const context = row.market_context?.trim() ?? "";
    const takeaway = context ? firstSentence(context) : "";
    const rest = context ? restAfterFirstSentence(context) : "";
    const expanded = open || isActive;

    return (
        <Card className={cn("rounded-[18px] transition-colors", isActive && ACTIVE_NARRATION_CLASS)}>
            <CardHeader className={cn(CARD_HEAD, "pb-3 space-y-2")}>
                <div className="flex items-baseline justify-between gap-x-4 gap-y-1 flex-wrap">
                    <div className="flex items-center gap-1">
                        <div className="text-meta font-bold uppercase tracking-[0.14em] text-accent-blue">
                            Market Context
                        </div>
                        {narrate}
                    </div>
                    <CardDescription className="text-xs font-mono tabular-nums">
                        {row.entries.length} ticker{row.entries.length === 1 ? "" : "s"}
                        {" · "}generated {formatTimestamp(row.created_at)}
                    </CardDescription>
                </div>
            </CardHeader>
            <CardContent className={cn(CARD_BODY, "pt-0 space-y-4")}>
                {takeaway && (
                    <div className="space-y-1.5">
                        <p className="text-sm sm:text-[15px] text-foreground/90 leading-snug">{takeaway}</p>
                        {rest && expanded && (
                            <p className="text-xs text-muted-foreground leading-relaxed">{rest}</p>
                        )}
                        {rest && (
                            <ExpandToggle open={expanded} onClick={() => setOpen(!open)} label="full context" />
                        )}
                    </div>
                )}
                <MarketLevelsRow levels={briefing?.market_levels} />
                {briefing?.sector_rotation && <SectorRotationBlock text={briefing.sector_rotation} />}
                {briefing?.earnings_tonight_risk && briefing.earnings_tonight_risk.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-micro uppercase tracking-wider text-card-sub">
                            Earnings tonight
                        </span>
                        {briefing.earnings_tonight_risk.map((t) => (
                            <span key={t} className="text-meta font-mono rounded-md bg-chip px-1.5 py-0.5">
                                {t}
                            </span>
                        ))}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

function MarketLevelsRow({ levels }: { levels?: MarketLevels }) {
    if (!levels) return null;
    const tiles: Array<{ label: string; value: string; tone: string }> = [];
    if (levels.support) tiles.push({ label: "S&P support", value: levels.support, tone: "text-primary" });
    if (levels.resistance)
        tiles.push({ label: "S&P resistance", value: levels.resistance, tone: "text-destructive" });
    if (levels.vix) tiles.push({ label: "VIX", value: levels.vix, tone: "text-accent-amber" });
    if (tiles.length === 0) return null;
    // Two columns on a phone; an odd last tile (usually VIX) takes the full row.
    const oddLast = tiles.length % 2 === 1;
    return (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {tiles.map((t, i) => (
                <LevelTile
                    key={t.label}
                    {...t}
                    wide={oddLast && i === tiles.length - 1}
                />
            ))}
        </div>
    );
}

function LevelTile({ label, value, tone, wide }: { label: string; value: string; tone: string; wide: boolean }) {
    const { head, note } = splitLevel(value);
    return (
        <div className={cn("min-w-0 rounded-xl bg-chip px-3 py-2", wide && "col-span-2 sm:col-span-1")}>
            <div className="text-micro uppercase tracking-wider text-card-sub">{label}</div>
            <div className={cn("text-lg font-mono tabular-nums leading-tight break-words", tone)}>{head}</div>
            {note && <p className="mt-1 text-meta text-muted-foreground leading-snug break-words">{note}</p>}
        </div>
    );
}

function SectorRotationBlock({ text }: { text: string }) {
    const [open, setOpen] = useState(false);
    const parsed = parseSectorRotation(text);
    if (!parsed) {
        return (
            <div className="space-y-1">
                <span className="text-micro uppercase tracking-wider text-card-sub">Sector rotation</span>
                <p className={cn("text-xs text-muted-foreground leading-relaxed", !open && "line-clamp-2")}>
                    {text}
                </p>
                <ExpandToggle open={open} onClick={() => setOpen(!open)} label="rotation" />
            </div>
        );
    }
    return (
        <div className="space-y-2">
            <span className="text-micro uppercase tracking-wider text-card-sub">Sector rotation</span>
            <RotationRow direction="in" chips={parsed.inflows} />
            <RotationRow direction="out" chips={parsed.outflows} />
            {parsed.theme && (
                <p className="text-xs text-muted-foreground leading-relaxed italic">{parsed.theme}</p>
            )}
        </div>
    );
}

function RotationRow({ direction, chips }: { direction: "in" | "out"; chips: RotationChip[] }) {
    if (chips.length === 0) return null;
    const isIn = direction === "in";
    const Icon = isIn ? ArrowUpRight : ArrowDownRight;
    return (
        <div className="flex items-start gap-2">
            <Icon
                className={cn("h-3.5 w-3.5 mt-1 shrink-0", isIn ? "text-primary" : "text-destructive")}
                aria-label={isIn ? "Inflows" : "Outflows"}
            />
            <div className="flex flex-wrap gap-1.5">
                {chips.map((c) => (
                    <span
                        key={c.name}
                        title={c.detail ?? undefined}
                        className={cn(
                            "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[length:var(--text-micro)]",
                            isIn
                                ? "bg-[rgba(62,215,140,0.08)] text-foreground/85"
                                : "bg-[rgba(251,113,133,0.08)] text-foreground/85",
                        )}
                    >
                        {c.name}
                        {c.figure && (
                            <span
                                className={cn(
                                    "font-mono tabular-nums",
                                    isIn ? "text-primary" : "text-destructive",
                                )}
                            >
                                {c.figure}
                            </span>
                        )}
                    </span>
                ))}
            </div>
        </div>
    );
}

/* ───────────────────────── Briefing grid ───────────────────────── */

type BriefingSection = typeof EVENTS_ID | typeof THEMES_ID | typeof GEO_ID | typeof RISK_ID;

interface SectionDef {
    id: BriefingSection;
    label: string;
    count: number;
    accent: string;
}

const SEVERITY_DOT: Record<Severity, string> = {
    high: "bg-destructive",
    medium: "bg-accent-amber",
    low: "bg-accent-amber/60",
};

/**
 * Events, risks, themes and headlines side by side — every headline visible
 * at once, each item's detail one tap away.
 */
export function BriefingGrid({
    briefing,
    activeNarrationId,
    narrateFor,
}: {
    briefing: WatchlistBriefing;
    activeNarrationId: string | null;
    narrateFor: (id: string, label: string) => ReactNode;
}) {
    const sections = (
        [
            { id: EVENTS_ID, label: "Upcoming events", count: briefing.upcoming_events?.length ?? 0, accent: "text-accent-purple" },
            { id: RISK_ID, label: "Risk flags", count: briefing.risk_flags?.length ?? 0, accent: "text-destructive" },
            { id: THEMES_ID, label: "Hot themes", count: briefing.hot_themes?.length ?? 0, accent: "text-accent-cyan" },
            { id: GEO_ID, label: "Headlines", count: briefing.geopolitical_headlines?.length ?? 0, accent: "text-accent-amber" },
        ] satisfies SectionDef[]
    ).filter((sec) => sec.count > 0);
    if (sections.length === 0) return null;

    return (
        <div className="grid gap-3 sm:gap-4 md:grid-cols-2 2xl:grid-cols-4 items-start">
            {sections.map((sec) => (
                <Card
                    key={sec.id}
                    className={cn(
                        "rounded-[18px] transition-colors",
                        activeNarrationId === sec.id && ACTIVE_NARRATION_CLASS,
                    )}
                >
                    <CardHeader className={cn(CARD_HEAD, "pb-2")}>
                        <div className="flex items-center gap-1.5">
                            {sec.id === RISK_ID && <AlertTriangle className="h-3.5 w-3.5 text-destructive/80" />}
                            <div className={cn("text-[length:var(--text-meta)] font-bold uppercase tracking-[0.14em]", sec.accent)}>
                                {sec.label}
                            </div>
                            <span className="text-meta font-mono tabular-nums text-card-sub">{sec.count}</span>
                            {narrateFor(sec.id, `Narrate ${sec.label.toLowerCase()}`)}
                        </div>
                    </CardHeader>
                    <CardContent className={cn(CARD_BODY, "pt-0")}>
                        <SectionBody section={sec.id} briefing={briefing} />
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}

function SectionBody({ section, briefing }: { section: BriefingSection; briefing: WatchlistBriefing }) {
    if (section === RISK_ID) return <RiskList flags={briefing.risk_flags ?? []} />;
    if (section === EVENTS_ID) {
        return (
            <ItemList
                items={(briefing.upcoming_events ?? []).map((t) => {
                    const e = splitEvent(t);
                    return { lead: e.when, head: e.head, body: e.body };
                })}
            />
        );
    }
    const source = section === THEMES_ID ? briefing.hot_themes : briefing.geopolitical_headlines;
    return <ItemList items={(source ?? []).map((t) => ({ lead: null, ...splitHeadline(t) }))} />;
}

interface ListItem {
    lead: string | null;
    head: string;
    body: string;
}

function ItemList({ items }: { items: ListItem[] }) {
    const hasLead = items.some((i) => i.lead);
    return (
        <div className="divide-y divide-[var(--color-hover)]">
            {items.map((item, i) => (
                <ExpandableRow
                    key={i}
                    lead={
                        hasLead ? (
                            <span className="text-meta font-mono tabular-nums text-accent-purple/90 leading-snug">
                                {item.lead ?? "—"}
                            </span>
                        ) : (
                            <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40 mt-[7px]" />
                        )
                    }
                    leadWidth={hasLead ? "w-[4.75rem]" : "w-2"}
                    head={item.head}
                    body={item.body}
                />
            ))}
        </div>
    );
}

function RiskList({ flags }: { flags: RiskFlag[] }) {
    return (
        <div className="divide-y divide-[var(--color-hover)]">
            {flags.map((flag, i) => {
                const { severity, label } = parseRiskFlag(flag);
                return (
                    <ExpandableRow
                        key={i}
                        lead={
                            <span
                                className={cn("h-2 w-2 rounded-full mt-[6px]", SEVERITY_DOT[severity])}
                                title={`${severity} severity`}
                            />
                        }
                        leadWidth="w-2"
                        head={label}
                        body={flag.details}
                    />
                );
            })}
        </div>
    );
}

function ExpandableRow({
    lead,
    leadWidth,
    head,
    body,
}: {
    lead: ReactNode;
    leadWidth: string;
    head: string;
    body: string;
}) {
    const [open, setOpen] = useState(false);
    const expandable = body.trim().length > 0;
    return (
        <button
            type="button"
            disabled={!expandable}
            onClick={() => setOpen(!open)}
            aria-expanded={expandable ? open : undefined}
            className="w-full text-left flex items-start gap-3 py-2.5 first:pt-0 last:pb-0 group disabled:cursor-default"
        >
            <span className={cn("shrink-0 flex", leadWidth)}>{lead}</span>
            <span className="min-w-0 flex-1">
                <span
                    className={cn(
                        "block text-[13px] text-foreground/90 leading-snug group-enabled:group-hover:text-foreground",
                        !open && "line-clamp-2",
                    )}
                >
                    {head}
                </span>
                {open && (
                    <span className="block text-xs text-muted-foreground leading-relaxed mt-1">{body}</span>
                )}
            </span>
            {expandable && (
                <ChevronDown
                    className={cn(
                        "h-3.5 w-3.5 mt-0.5 shrink-0 text-card-sub transition-transform",
                        open && "rotate-180",
                    )}
                />
            )}
        </button>
    );
}

export function ExpandToggle({
    open,
    onClick,
    label,
}: {
    open: boolean;
    onClick: () => void;
    label: string;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-expanded={open}
            className="inline-flex items-center gap-1 text-micro font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
            {open ? "Less" : `Read ${label}`}
            <ChevronDown className={cn("h-3 w-3 transition-transform", open && "rotate-180")} />
        </button>
    );
}
