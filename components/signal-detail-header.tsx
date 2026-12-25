"use client"

import { ChevronLeft, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { convertUTCtoEastern } from "@/utils/date-utils";
import { formatBarInterval } from "@/utils/format-utils";
import type { Notification } from "@/types/notification";

type HeaderSignal = Pick<
  Notification,
  "ticker" | "action" | "qty" | "price" | "interval" | "channel" | "channel_name" | "liveorder" | "created_at"
>;

export function SignalHeaderChips({ notification }: { notification: HeaderSignal }) {
  const interval = formatBarInterval(notification.interval);
  const channel = notification.channel_name || notification.channel || "Main";
  return (
    <div className="flex items-center flex-wrap gap-2">
      <span data-signal-ticker className="text-xl md:text-[26px] font-bold tracking-tight mr-1">{notification.ticker}</span>
      <span
        className={`px-2.5 py-0.5 rounded-lg text-xs font-bold tracking-[0.05em] ${notification.action == "buy" ? "bg-primary text-primary-foreground" : "bg-destructive text-destructive-foreground"}`}
      >
        {notification.action.toUpperCase()}
      </span>
      <span className="px-2 py-0.5 rounded-lg text-xs font-mono font-semibold bg-chip text-muted-foreground">
        {notification.qty || 1}x
      </span>
      <span className="font-mono text-lg md:text-2xl font-semibold">${Number(notification.price).toFixed(2)}</span>
      {interval && (
        <span
          title="The strategy's bar interval"
          className="inline-flex items-center rounded-lg bg-[rgba(192,132,252,0.10)] px-2 py-0.5 text-xs font-semibold text-accent-purple"
        >
          {interval}
        </span>
      )}
      <span
        title={channel}
        className="inline-flex items-center rounded-lg bg-[rgba(244,114,182,0.10)] px-2 py-0.5 text-xs font-semibold text-[#f472b6] max-md:block max-md:max-w-[55vw] max-md:truncate"
      >
        {channel}
      </span>
      {!notification.liveorder && (
        <span
          title="Paper Trade"
          className="px-2 py-0.5 rounded-lg text-micro font-bold tracking-[0.06em] bg-[rgba(96,165,250,0.12)] text-accent-blue"
        >
          PAPER
        </span>
      )}
      <span className="font-mono text-xs text-card-sub">
        {convertUTCtoEastern(notification.created_at, "hh:mm a", false)}
      </span>
    </div>
  );
}

interface PhoneHeaderProps {
  /** Null while the opened signal loads: the buttons still render. */
  notification: HeaderSignal | null;
  auditOpen: boolean;
  onBack: () => void;
  onOpenAudit: () => void;
}

export function SignalDetailPhoneHeader({ notification, auditOpen, onBack, onOpenAudit }: PhoneHeaderProps) {
  return (
    <div data-signal-phone-header className="px-2 py-1 min-h-12 shrink-0 flex items-start gap-1">
      <Button
        variant="ghost"
        size="sm"
        onClick={onBack}
        className="h-10 w-10 p-0 shrink-0"
        aria-label="Back to notifications"
      >
        <ChevronLeft className="h-5 w-5" />
      </Button>
      <div className="flex-1 min-w-0 py-1.5">
        {notification && <SignalHeaderChips notification={notification} />}
      </div>
      <Button
        variant={auditOpen ? "default" : "secondary"}
        size="sm"
        onClick={onOpenAudit}
        className="h-10 text-xs rounded-[10px] shrink-0"
      >
        <FileText className="h-4 w-4 mr-1" />
        Audit
      </Button>
    </div>
  );
}
