"use client"

import { useMemo, useState } from "react"
import { ChevronDown, Copy, KeyRound, Loader2, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { AccountTag, ModeChip } from "@/components/strategies/section-ui"
import { isPinnedToChannel, webhookUrlFor } from "@/components/channels/channel-model"
import type { AccountLite, ChannelRow, ChannelSaveInput, StrategyLite } from "@/hooks/useChannelsData"
import { cn } from "@/lib/utils"

interface ChannelSheetProps {
  open: boolean
  /** The channel being edited; null opens a blank "New channel" sheet. */
  channel: ChannelRow | null
  channels: ChannelRow[]
  strategies: StrategyLite[]
  accounts: AccountLite[]
  accountColor: (account: string) => string
  onOpenChange: (open: boolean) => void
  onSave: (input: ChannelSaveInput) => Promise<boolean>
  onRotate: (channel: ChannelRow) => Promise<void>
  onCopy: (channel: ChannelRow) => void
  /** Shown above the strategy picks: what trades without this channel. */
  children?: React.ReactNode
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={htmlFor} className="text-[12.5px] font-semibold">{label}</Label>
      {children}
      {hint && <p className="text-xs text-card-sub">{hint}</p>}
    </div>
  )
}

function WebhookField({ channel, onRotate, onCopy }: { channel: ChannelRow; onRotate: ChannelSheetProps["onRotate"]; onCopy: ChannelSheetProps["onCopy"] }) {
  const [confirming, setConfirming] = useState(false)
  const [rotating, setRotating] = useState(false)
  const isLegacy = !channel.has_webhook_secret
  const shown = webhookUrlFor({ code: channel.code, webhook_secret: channel.webhook_secret ? "••••••" : null })
  const rotate = async () => {
    setRotating(true)
    setConfirming(false)
    try {
      await onRotate(channel)
    } finally {
      setRotating(false)
    }
  }
  return (
    <Field label="Webhook URL" htmlFor="channel-url">
      <div className="flex gap-1.5">
        <Input id="channel-url" readOnly value={shown} className="h-11 min-w-0 flex-1 font-mono text-xs text-muted-foreground" />
        <Button type="button" variant="secondary" className="h-11" onClick={() => onCopy(channel)}>
          <Copy />
          Copy
        </Button>
      </div>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        {isLegacy ? (
          <span className="inline-flex items-center gap-1.5 text-accent-amber">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />No key — anyone with the code can post
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />Key set
          </span>
        )}
        {confirming ? (
          <span className="inline-flex items-center gap-1" role="group" aria-label="Confirm key change">
            <span>Old URL stops working.</span>
            <Button type="button" size="sm" className="h-8" onClick={rotate}>
              {isLegacy ? "Secure" : "Rotate"}
            </Button>
            <Button type="button" variant="ghost" size="sm" className="h-8" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </span>
        ) : (
          <Button type="button" variant="ghost" size="sm" className="h-8" onClick={() => setConfirming(true)} disabled={rotating}>
            {rotating && <Loader2 className="animate-spin" />}
            {isLegacy ? "Secure with a key" : "Rotate key"}
          </Button>
        )}
      </div>
    </Field>
  )
}

function StrategyOption({
  strategy,
  checked,
  pinned,
  otherChannels,
  account,
  accountColor,
  onToggle,
}: {
  strategy: StrategyLite
  checked: boolean
  pinned: boolean
  otherChannels: string[]
  account: string | null
  accountColor: (account: string) => string
  onToggle: () => void
}) {
  const id = `channel-strategy-${strategy.id}`
  return (
    <label
      htmlFor={id}
      className={cn("flex min-h-11 items-center gap-3 rounded-[10px] px-2.5 py-1.5", pinned ? "cursor-not-allowed" : "cursor-pointer hover:bg-hover")}
      title={pinned ? "Only listens to this channel — turn it off or give it another channel first" : undefined}
    >
      <Checkbox id={id} checked={checked} onCheckedChange={onToggle} disabled={pinned} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[13.5px] font-medium", strategy.active ? "text-foreground" : "text-card-sub")}>
          {strategy.name}
        </span>
        {(otherChannels.length > 0 || !strategy.active || pinned) && (
          <span className="block truncate text-[11.5px] text-card-sub">
            {[
              !strategy.active && "off",
              pinned && "only listens here",
              otherChannels.length > 0 && `also ${otherChannels.join(", ")}`,
            ].filter(Boolean).join(" · ")}
          </span>
        )}
      </span>
      {strategy.mode === "live" && <ModeChip mode="live" dim={!strategy.active} />}
      {account ? <AccountTag account={account} color={accountColor(account)} dim={!strategy.active} /> : <span className="text-[11.5px] text-card-sub">default</span>}
    </label>
  )
}

/**
 * New / edit channel. The strategy checklist IS the routing: a channel feeds
 * only the strategies ticked here (the old Exclusive switch is gone).
 */
export function ChannelSheet(props: ChannelSheetProps) {
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 bg-elevated p-0 sm:max-w-[500px]">
        {props.open && <ChannelForm key={props.channel?.code ?? "new"} {...props} />}
      </SheetContent>
    </Sheet>
  )
}

function ChannelForm({ channel, channels, strategies, accounts, accountColor, onOpenChange, onSave, onRotate, onCopy, children }: ChannelSheetProps) {
  const code = channel?.code ?? null
  const [name, setName] = useState(channel?.name ?? "")
  const [account, setAccount] = useState(channel?.account_number ?? accounts[0]?.account_number ?? "")
  const [webhookOn, setWebhookOn] = useState(channel?.webhook_enabled ?? false)
  const [allowLive, setAllowLive] = useState(channel?.allow_live === true)
  const [picked, setPicked] = useState<Set<number>>(
    () => new Set(strategies.filter((s) => code && (s.channel_match ?? []).includes(code)).map((s) => s.id))
  )
  const [showOthers, setShowOthers] = useState(!code)
  const [saving, setSaving] = useState(false)
  const [showValidation, setShowValidation] = useState(false)

  const channelNames = useMemo(() => new Map(channels.map((c) => [c.code, c.name])), [channels])
  const byActive = (a: StrategyLite, b: StrategyLite) => Number(b.active) - Number(a.active)
  const onHere = strategies.filter((s) => code && (s.channel_match ?? []).includes(code)).sort(byActive)
  const others = strategies.filter((s) => !code || !(s.channel_match ?? []).includes(code)).sort(byActive)
  const liveListening = strategies.some((s) => picked.has(s.id) && s.mode === "live")

  const toggle = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const optionFor = (s: StrategyLite) => (
    <StrategyOption
      key={s.id}
      strategy={s}
      checked={picked.has(s.id)}
      pinned={!!code && isPinnedToChannel(s, code)}
      otherChannels={(s.channel_match ?? []).filter((c) => c !== code).map((c) => channelNames.get(c) ?? c)}
      account={s.account_number || account || null}
      accountColor={accountColor}
      onToggle={() => toggle(s.id)}
    />
  )

  const save = async () => {
    if (!name.trim() || !account) {
      setShowValidation(true)
      return
    }
    setSaving(true)
    const ok = await onSave({ code: code ?? undefined, name: name.trim(), account_number: account, allow_live: allowLive, webhook_enabled: webhookOn, strategy_ids: [...picked] })
    setSaving(false)
    if (ok) onOpenChange(false)
  }

  return (
    <>
      <div className="space-y-1 px-7 pb-2 pt-6">
        <SheetTitle className="text-xl font-bold">{channel ? "Edit channel" : "New channel"}</SheetTitle>
        <SheetDescription className="text-[12.5px]">
          {channel ? `Created ${new Date(channel.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "Picks which strategies trade its signals."}
        </SheetDescription>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto px-7 pb-6 pt-4">
        <Field label="Name" htmlFor="channel-name">
          <Input
            id="channel-name"
            value={name}
            onChange={(e) => { setName(e.target.value); setShowValidation(false) }}
            placeholder="e.g. SPY breakouts"
            className={cn("h-11", showValidation && !name.trim() && "ring-2 ring-destructive/60")}
            aria-invalid={showValidation && !name.trim()}
          />
          {showValidation && !name.trim() && <p className="text-xs text-destructive">Name is required</p>}
        </Field>

        <Field label="Webhook">
          <div>
            <SegmentedToggle
              ariaLabel="Webhook URL"
              options={[
                { value: "off", label: "No URL", tone: "neutral" },
                { value: "on", label: "Has a URL", tone: "green" },
              ]}
              value={webhookOn ? "on" : "off"}
              onChange={(v) => setWebhookOn(v === "on")}
            />
          </div>
          <p className="text-xs text-card-sub">
            {!webhookOn
              ? "Nothing outside can post to it. It takes only signals and orders from inside."
              : channel?.webhook_enabled ? "An outside alert can post signals to it." : "Save to get the URL. An outside alert can then post signals to it."}
          </p>
        </Field>

        {channel?.webhook_enabled && webhookOn && <WebhookField channel={channel} onRotate={onRotate} onCopy={onCopy} />}

        <Field label="Default account" hint="Used when a strategy names no account.">
          <Select value={account} onValueChange={setAccount}>
            <SelectTrigger className="h-11" aria-label="Default account">
              <SelectValue placeholder="Pick an account" />
            </SelectTrigger>
            <SelectContent>
              {accounts.map((a) => (
                <SelectItem key={a.account_number} value={a.account_number}>
                  <span className="flex items-center gap-2">
                    <AccountTag account={a.account_number} color={accountColor(a.account_number)} />
                    <span className="text-xs text-card-sub">{a.nickname || (a.account_kind === "paper" ? "Paper" : "Live")}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {showValidation && !account && <p className="text-xs text-destructive">Pick an account</p>}
        </Field>

        {children}

        <fieldset className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <legend className="text-[12.5px] font-semibold">Strategies on this channel</legend>
            <span className="font-mono text-[11.5px] text-muted-foreground">{picked.size} picked</span>
          </div>
          <p className="-mt-1 text-xs text-card-sub">Only these can trade its signals.</p>
          <div className="rounded-[14px] bg-panel p-1">
            {onHere.map(optionFor)}
            {onHere.length === 0 && !showOthers && (
              <p className="px-2.5 py-3 text-[12.5px] text-card-sub">None yet — signals here are logged, never traded.</p>
            )}
            {others.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setShowOthers((v) => !v)}
                  aria-expanded={showOthers}
                  className="flex min-h-11 w-full items-center gap-2 rounded-[10px] px-2.5 text-left text-[13px] font-semibold text-muted-foreground hover:text-foreground"
                >
                  <ChevronDown className={cn("h-4 w-4 transition-transform", showOthers && "rotate-180")} aria-hidden="true" />
                  {code ? `Add from other strategies (${others.length})` : `Your strategies (${others.length})`}
                </button>
                {showOthers && others.map(optionFor)}
              </>
            )}
            {strategies.length === 0 && (
              <p className="px-2.5 py-3 text-[12.5px] text-card-sub">No strategies yet — create one on the Strategies tab.</p>
            )}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-[12.5px] font-semibold">Live trading</legend>
          <SegmentedToggle
            ariaLabel="Live trading"
            options={[
              { value: "blocked", label: "Blocked", tone: "neutral" },
              { value: "allowed", label: "Allowed", tone: "green" },
            ]}
            value={allowLive ? "allowed" : "blocked"}
            onChange={(v) => setAllowLive(v === "allowed")}
          />
          <p className="text-xs text-card-sub">
            {allowLive
              ? "Live strategies picked here trade real money."
              : liveListening
                ? "A live strategy is picked — it will be skipped. Paper still trades."
                : "Live strategies are skipped. Paper still trades."}
          </p>
        </fieldset>
      </div>

      <div className="flex items-center justify-end gap-2 px-7 pb-6 pt-4">
        <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button onClick={save} disabled={saving}>
          {saving && <Loader2 className="animate-spin" />}
          {channel ? "Save" : "Create channel"}
        </Button>
      </div>
    </>
  )
}
