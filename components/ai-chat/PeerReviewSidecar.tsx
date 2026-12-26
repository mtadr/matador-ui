"use client";

import { AlertCircle, Loader2, Sparkles } from "lucide-react";
import type { PeerReviewVerdictData } from "@/contexts/AIChatContext";
import { cn } from "@/lib/utils";

interface PeerReviewSidecarProps {
  streaming: boolean;
  cached?: boolean;
  content: string;
  verdict?: PeerReviewVerdictData;
  error?: string;
}

function verdictTone(summary: string | undefined): "aligned" | "concern" | "significant" | "neutral" {
  if (!summary) return "neutral";
  const lower = summary.toLowerCase();
  if (lower.includes("significant concern")) return "significant";
  if (lower.includes("some concern") || lower.includes("concern")) return "concern";
  if (lower.includes("aligned") || lower.includes("looks aligned")) return "aligned";
  return "neutral";
}

const TONE_STYLES: Record<
  ReturnType<typeof verdictTone>,
  { dot: string; text: string }
> = {
  aligned: {
    dot: "bg-primary",
    text: "text-primary",
  },
  concern: {
    dot: "bg-accent-amber",
    text: "text-[#e7cd76]",
  },
  significant: {
    dot: "bg-destructive",
    text: "text-destructive",
  },
  neutral: {
    dot: "bg-muted-foreground",
    text: "text-foreground/80",
  },
};

function AxisRow({
  label,
  rating,
  rationale,
}: {
  label: string;
  rating?: string;
  rationale?: string;
}) {
  if (!rationale) return null;
  return (
    <div className="grid grid-cols-[100px_minmax(0,1fr)] items-start gap-x-3 gap-y-0.5 text-[12px]">
      <div className="flex flex-col gap-0.5">
        <span className="font-bold text-foreground">{label}</span>
        {rating && (
          <span className="inline-block w-fit rounded-md bg-white/5 px-1 py-0.5 text-micro uppercase leading-tight tracking-wider text-muted-foreground">
            {rating}
          </span>
        )}
      </div>
      <div className="leading-[1.55] text-muted-foreground">{rationale}</div>
    </div>
  );
}

export function PeerReviewSidecar({
  streaming,
  cached,
  content,
  verdict,
  error,
}: PeerReviewSidecarProps) {
  const tone = verdictTone(verdict?.summary);
  const styles = TONE_STYLES[tone];

  // Until parsed axes arrive, show the streaming raw text so the user sees
  // progress. Once verdict is populated we switch to the structured view.
  const renderBody = () => {
    if (error) {
      return (
        <div className="flex items-start gap-2 text-[11px] text-destructive">
          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>{error}</span>
        </div>
      );
    }
    if (!verdict) {
      return (
        <div className="space-y-1.5">
          <div className="whitespace-pre-wrap text-meta leading-tight text-muted-foreground font-mono">
            {content || (streaming ? "Reviewing…" : "")}
          </div>
        </div>
      );
    }
    return (
      <div className="space-y-2">
        <AxisRow label="Bias" rating={verdict.bias?.rating} rationale={verdict.bias?.rationale} />
        <AxisRow label="Setup" rating={verdict.setup?.rating} rationale={verdict.setup?.rationale} />
        <AxisRow label="Risk" rating={verdict.risk?.rating} rationale={verdict.risk?.rationale} />
        <AxisRow label="Signal" rating={verdict.signal?.rating} rationale={verdict.signal?.rationale} />
        {verdict.summary && (
          <div className="mt-2 flex items-start gap-1.5">
            <span className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", styles.dot)} />
            <span className={cn("text-[11.5px] leading-[1.55]", styles.text)}>
              {verdict.summary}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="overflow-hidden rounded-[18px] bg-[rgba(234,179,8,0.07)]">
      <div className="flex items-baseline gap-2 px-4 pb-1 pt-3.5">
        <Sparkles className="h-3 w-3 self-center text-accent-amber" />
        <span className="text-meta font-bold uppercase tracking-[0.12em] text-accent-amber">
          Peer review
        </span>
        {streaming && (
          <span className="ml-auto flex items-center gap-1 text-meta text-card-sub">
            <Loader2 className="h-3 w-3 animate-spin" />
            streaming
          </span>
        )}
        {!streaming && cached && (
          <span className="ml-auto text-meta text-card-sub">cached</span>
        )}
        {!streaming && !cached && verdict && (
          <span className="ml-auto text-meta text-card-sub">advisory</span>
        )}
      </div>
      <div className="space-y-1 px-4 pb-3.5 pt-1">
        {renderBody()}
        <div className="pt-1 text-micro text-card-sub">
          Advisory only — not a recommendation.
        </div>
      </div>
    </div>
  );
}
