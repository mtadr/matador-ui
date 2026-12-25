/**
 * Pure text helpers that turn the agent's long-form briefing prose into
 * scannable pieces (headline + detail, time + event, inflow/outflow chips).
 * Every parser degrades to the raw text when the shape isn't recognised, so
 * an unexpected agent output still renders — just less compactly.
 */
import type { BiasTone, RiskFlag, Severity } from "@/app/research/research-types";

const SENTENCE_BREAK = /(?<=[.!?])\s+(?=[A-Z("'$])/;

/** First sentence of a paragraph (decimals like "$1.6T" don't split). */
export function firstSentence(text: string): string {
    const trimmed = text.trim();
    return trimmed.split(SENTENCE_BREAK)[0] ?? trimmed;
}

/** Everything after the first sentence ("" when there's only one). */
export function restAfterFirstSentence(text: string): string {
    const parts = text.trim().split(SENTENCE_BREAK);
    return parts.slice(1).join(" ");
}

export interface SplitItem {
    head: string;
    body: string;
}

const MAX_HEAD = 110;

/**
 * "Topic: long detail…" → { head: "Topic", body: "long detail…" }. Falls back
 * to an em-dash clause, then to the first sentence.
 */
export function splitHeadline(text: string): SplitItem {
    const t = text.trim();
    const colon = t.indexOf(": ");
    if (colon > 0 && colon <= MAX_HEAD) {
        return { head: t.slice(0, colon), body: t.slice(colon + 2) };
    }
    const dash = t.search(/\s[—–]\s/);
    if (dash > 0 && dash <= MAX_HEAD) {
        return { head: t.slice(0, dash), body: t.slice(dash + 3).replace(/^\s+/, "") };
    }
    const head = firstSentence(t);
    return { head, body: restAfterFirstSentence(t) };
}

const PAREN_GROUP = /\([^)]*\)/g;
const LEVEL_TOKEN = /\$?\d[\d,]*(?:\.\d+)?(?:\s*[–-]\s*\$?\d[\d,]*(?:\.\d+)?)?/g;

/**
 * A market level as the agent writes it — usually "7,300", sometimes prose
 * like "7,475 (Mon. value area high) → 7,530–7,640 (50-day MA)". The head is
 * the levels outside parentheses ("7,475 · 7,530–7,640"); the note keeps the
 * full text, and is "" when it would only repeat the head.
 */
export function splitLevel(text: string): { head: string; note: string } {
    const t = text.trim();
    const tokens = t.replace(PAREN_GROUP, " ").match(LEVEL_TOKEN) ?? [];
    if (tokens.length === 0) return { head: t, note: "" };
    const head = tokens.map((s) => s.replace(/\s+/g, "")).join(" · ");
    return { head, note: head === t ? "" : t };
}

export interface TimedItem extends SplitItem {
    when: string | null;
}

const WHEN_PREFIX = new RegExp(
    "^(" +
        "\\d{1,2}(?::\\d{2})?\\s?(?:am|pm)(?:\\s?ET)?" +
        "|(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\\.?\\s+[A-Z][a-z]{2}\\s+\\d{1,2}(?:\\s+(?:AMC|BMO))?" +
        "|[A-Z][a-z]{2}\\s+\\d{1,2}(?:\\s*[-–]\\s*\\d{1,2})?(?:\\s+(?:AMC|BMO))?" +
        "|Next week|Tomorrow|Tonight|Today|Pre-?market|After hours" +
        ")\\s+[—–-]\\s+",
    "i",
);

/** "8:30am ET — October PPI: Headline…" → when "8:30am ET", head "October PPI". */
export function splitEvent(text: string): TimedItem {
    const t = text.trim();
    const m = WHEN_PREFIX.exec(t);
    const rest = m ? t.slice(m[0].length) : t;
    let split = splitHeadline(rest);
    // "Collins speaks; 3:50pm ET — Bowman speaks" — the dash belongs to a
    // second timed item, not a headline break; keep the sentence whole.
    if (/\d(?::\d{2})?\s?(?:am|pm)(?:\s?ET)?$/i.test(split.head)) {
        split = { head: firstSentence(rest), body: restAfterFirstSentence(rest) };
    }
    return { when: m ? m[1] : null, ...split };
}

export interface RotationChip {
    name: string;
    /** Short figure shown on the chip (first % move, else a short ticker list). */
    figure: string | null;
    /** Full parenthetical, for the tooltip. */
    detail: string | null;
}

export interface SectorRotation {
    inflows: RotationChip[];
    outflows: RotationChip[];
    theme: string | null;
}

/** Split on `;` / `,` only at paren depth 0. */
function splitTopLevel(text: string): string[] {
    const out: string[] = [];
    let depth = 0;
    let buf = "";
    for (const ch of text) {
        if (ch === "(") depth++;
        if (ch === ")") depth = Math.max(0, depth - 1);
        if (depth === 0 && (ch === ";" || ch === ",")) {
            out.push(buf);
            buf = "";
            continue;
        }
        buf += ch;
    }
    out.push(buf);
    return out.map((s) => s.trim().replace(/\.$/, "")).filter(Boolean);
}

function toChip(raw: string): RotationChip {
    const paren = /^(.*?)\s*\((.*)\)\s*$/.exec(raw);
    const name = (paren ? paren[1] : raw).replace(/^select\s+/i, "").trim();
    const detail = paren ? paren[2].trim() : null;
    if (!detail) return { name, figure: null, detail: null };
    const pct = /[+-]\d+(?:\.\d+)?%/.exec(detail);
    const figure = pct ? pct[0] : detail.length <= 18 ? detail : null;
    return { name, figure, detail };
}

/** Parse "INFLOWS: …; … OUTFLOWS: …, … The rotation theme is: …". */
export function parseSectorRotation(text: string): SectorRotation | null {
    const m = /INFLOWS?:\s*([\s\S]*?)\s*OUTFLOWS?:\s*([\s\S]*)$/i.exec(text.trim());
    if (!m) return null;
    let outText = m[2];
    let theme: string | null = null;
    const themeAt = outText.search(/\.\s+(?:The\s+)?(?:rotation\s+)?theme(?:\s+is)?:?/i);
    if (themeAt >= 0) {
        theme = outText
            .slice(themeAt + 1)
            .replace(/^\s*(?:The\s+)?(?:rotation\s+)?theme(?:\s+is)?:?\s*/i, "")
            .trim();
        outText = outText.slice(0, themeAt);
    }
    const inflows = splitTopLevel(m[1]).map(toChip);
    const outflows = splitTopLevel(outText).map(toChip);
    if (inflows.length === 0 && outflows.length === 0) return null;
    return { inflows, outflows, theme: theme ? theme.replace(/\.$/, "") : null };
}

/**
 * Resolve a risk flag's severity and a clean label. Prefers an explicit
 * `severity` field, else infers it from a leading status emoji (🔴/🟠/🟡)
 * in the `risk` string and strips that emoji from the displayed label.
 */
export function parseRiskFlag(flag: RiskFlag): { severity: Severity; label: string } {
    const raw = flag.risk?.trim() ?? "";
    const explicit = flag.severity?.toLowerCase();
    let severity: Severity | null =
        explicit === "high" || explicit === "medium" || explicit === "low" ? explicit : null;
    let label = raw;
    const emojiMap: Array<[string, Severity]> = [
        ["🔴", "high"],
        ["🟠", "medium"],
        ["🟡", "low"],
        ["🟢", "low"],
    ];
    for (const [emoji, sev] of emojiMap) {
        if (raw.startsWith(emoji)) {
            if (!severity) severity = sev;
            label = raw.slice(emoji.length).trim();
            break;
        }
    }
    return { severity: severity ?? "medium", label };
}

export function biasTone(bias: string): BiasTone {
    const b = bias.toLowerCase();
    if (b.includes("bull") || b.includes("long")) return "bull";
    if (b.includes("bear") || b.includes("short")) return "bear";
    return "neutral";
}

/** Coerce a possibly-string numeric field so `.toFixed` never throws. */
export function toNum(v: number | string): number {
    const n = typeof v === "number" ? v : parseFloat(v);
    return Number.isFinite(n) ? n : 0;
}

export function formatEarnings(date?: string, session?: string): string | null {
    if (!date) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const label = m ? `${Number(m[2])}/${Number(m[3])}` : date;
    return session ? `${label} ${session.toUpperCase()}` : label;
}

export function liquidityTone(liq: string): string {
    const v = liq.toLowerCase();
    if (v.includes("tight")) return "text-primary";
    if (v.includes("wide")) return "text-destructive";
    if (v.includes("moder")) return "text-accent-amber";
    return "";
}

export function formatTimestamp(iso: string): string {
    return new Date(iso).toLocaleString("en-US", {
        timeZone: "America/New_York",
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
    });
}

export function formatRunTime(iso: string | undefined): string {
    if (!iso) return "";
    return new Date(iso).toLocaleString("en-US", {
        timeZone: "America/New_York",
        hour: "numeric",
        minute: "2-digit",
    });
}
