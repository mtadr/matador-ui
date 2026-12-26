"use client"

import { ArrowRight, Copy, KeyRound, Loader2, ShieldCheck, Unlink } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  AccountTag,
  ModeChip,
  RowCard,
  RowSwitch,
  ScopeChip,
  StatusChip,
} from "@/components/strategies/section-ui"
import { ChannelAnnounceButton } from "@/components/channels/channel-announce-button"
import type { ChannelFeed } from "@/components/channels/channel-model"
import type { ChannelRow as Channel } from "@/hooks/useChannelsData"
import { cn } from "@/lib/utils"

/** Strategy chips shown before collapsing the rest into "+N". */
const MAX_STRATEGY_CHIPS = 4

interface ChannelRowProps {
  channel: Channel
  feed: ChannelFeed
  accountColor: (account: string) => string
  highlight: boolean
  toggling: boolean
  securing: boolean
  announcing: boolean
  onOpen: () => void
  onToggle: () => void
  onAnnounce: () => void
  onCopy: () => void
  onSecure: () => void
}

/** Where a signal goes: strategy chips → the accounts they land in. */
function FeedLine({ channel, feed, accountColor }: Pick<ChannelRowProps, "channel" | "feed" | "accountColor">) {
  if (feed.on.length === 0 && feed.off.length === 0) {
    return (
      <span className="text-[12.5px] text-card-sub">
        No strategy on this channel — signals are logged, never traded.
      </span>
    )
  }
  const shown = feed.on.slice(0, MAX_STRATEGY_CHIPS)
  const hidden = feed.on.length - shown.length
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
      {shown.map((s) => (
        <ScopeChip key={s.id} strong>{s.name}</ScopeChip>
      ))}
      {hidden > 0 && <span className="px-1 text-xs text-card-sub">+{hidden} more</span>}
      {feed.off.length > 0 && <span className="px-1 text-xs text-card-sub">+{feed.off.length} off</span>}
      {feed.on.length > 0 ? (
        <>
          <ArrowRight className="mx-0.5 h-3.5 w-3.5 shrink-0 text-card-sub" aria-label="trades into" />
          {feed.accounts.map((a) => (
            <AccountTag key={a} account={a} color={accountColor(a)} />
          ))}
        </>
      ) : (
        channel.account_number && <AccountTag account={channel.account_number} color={accountColor(channel.account_number)} dim />
      )}
    </span>
  )
}

export function ChannelRow({
  channel,
  feed,
  accountColor,
  highlight,
  toggling,
  securing,
  announcing,
  onOpen,
  onToggle,
  onAnnounce,
  onCopy,
  onSecure,
}: ChannelRowProps) {
  const isLegacy = !channel.has_webhook_secret
  const nothingListens = feed.on.length === 0 && feed.off.length === 0
  return (
    <RowCard
      className={cn(
        "flex flex-wrap items-center gap-x-5 gap-y-2 py-3 pl-4 pr-2 transition-colors duration-500",
        highlight && "bg-[rgba(62,215,140,0.10)]"
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 basis-[420px] space-y-2 rounded-xl py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`Edit ${channel.name}`}
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className={cn("text-[15px] font-semibold", channel.is_active ? "text-foreground" : "text-card-sub")}>
            {channel.name}
          </span>
          {feed.modes.map((m) => (
            <ModeChip
              key={m}
              mode={m}
              dim={!channel.is_active}
              title={m === "live-blocked" ? "A live strategy listens here but this channel blocks live trading" : undefined}
            />
          ))}
          {nothingListens && <StatusChip tone="warn" icon>Nothing listens</StatusChip>}
          {!nothingListens && feed.on.length === 0 && <StatusChip tone="neutral">All strategies off</StatusChip>}
          {!channel.webhook_enabled && <StatusChip tone="neutral" title="Nothing outside can post to this channel">No webhook URL</StatusChip>}
          {isLegacy && (
            <StatusChip tone="warn" title="No webhook key — anyone with the code can post">No key</StatusChip>
          )}
        </span>
        <FeedLine channel={channel} feed={feed} accountColor={accountColor} />
      </button>

      <div className="flex max-w-full flex-wrap items-center gap-1 max-sm:w-full max-sm:justify-between sm:shrink-0">
        <span
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-[10px] bg-elevated px-3 font-mono text-[12.5px]",
            channel.is_active ? "text-foreground" : "text-card-sub"
          )}
        >
          {!channel.webhook_enabled ? (
            <Unlink className="h-3.5 w-3.5 text-card-sub" aria-label="No webhook URL" />
          ) : isLegacy ? (
            <ShieldCheck className="h-3.5 w-3.5 text-accent-amber" aria-label="No webhook key" />
          ) : (
            <KeyRound className="h-3.5 w-3.5 text-primary" aria-label="Webhook key set" />
          )}
          {channel.code}
        </span>
        {isLegacy && (
          <Button
            variant="ghost"
            size="sm"
            className="h-11 text-accent-amber hover:text-accent-amber"
            onClick={onSecure}
            disabled={securing}
            title="Issue a webhook key — the alert URL must be updated afterwards"
          >
            {securing ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
            Secure
          </Button>
        )}
        {channel.webhook_enabled && (
          <Button
            variant="ghost"
            size="sm"
            className="h-11"
            onClick={onCopy}
            aria-label={`Copy webhook URL for ${channel.name}`}
          >
            <Copy />
            <span className="max-sm:hidden">Copy URL</span>
          </Button>
        )}
        <ChannelAnnounceButton name={channel.name} announce={channel.announce} busy={announcing} onToggle={onAnnounce} />
        <RowSwitch checked={channel.is_active} onCheckedChange={onToggle} disabled={toggling} label={`${channel.name} channel`} />
      </div>
    </RowCard>
  )
}
