"use client"

import { useCallback, useEffect, useState } from "react"
import { Check, Package } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { ApplyButton, TierTabs, WhyDisclosure, type GalleryTab } from "@/components/template-gallery-parts"
import { WatchdogAccountScope } from "@/components/watchdog-account-scope"
import { WatchdogModeSelect } from "@/components/watchdog-mode-select"
import { TIER_VARIANT } from "@/components/kit/automation/check-chips"
import { kindLabel } from "@/lib/kit/rules"
import type { AccountActivity, AccountScope, WatchdogMode } from "@/lib/kit/order-types"
import {
  WATCHDOG_RECIPES,
  WATCHDOG_TIERS,
  watchdogRecipeTemplates,
  watchdogTemplateBlocker,
  watchdogTemplatesByTier,
  watchdogTiersInOrder,
} from "@/lib/kit/rule-templates"
import type { WatchdogRecipe, WatchdogTemplate, WatchdogTemplateTier } from "@/lib/kit/rule-templates"

export interface ApplyOptions {
  mode: WatchdogMode
  accounts: AccountScope
}

/** The slice of an existing rule the gallery needs to say "Applied". */
export interface ExistingRule {
  name: string
  mode: string
}

interface Props {
  existing: ExistingRule[]
  /** A create is in flight somewhere: every Apply is disabled. */
  busy: boolean
  onApply: (t: WatchdogTemplate, opts: ApplyOptions) => Promise<void>
  onApplyRecipe: (r: WatchdogRecipe, opts: ApplyOptions) => Promise<void>
  onCustomize: (t: WatchdogTemplate, opts: ApplyOptions) => void
  accounts: AccountActivity[]
}

type Tab = WatchdogTemplateTier | "recipes"

const TABS: GalleryTab<Tab>[] = [
  ...watchdogTiersInOrder().map((tier) => ({
    value: tier as Tab,
    label: WATCHDOG_TIERS[tier].label,
    blurb: WATCHDOG_TIERS[tier].blurb,
  })),
  {
    value: "recipes",
    label: "Recipes",
    blurb: "Packs of templates applied together, one after another, skipping any rule you already have.",
  },
]

const ARMED_LABEL = "Confirm — acts on real positions"

/** How long an armed live apply stays armed before it quietly reverts. */
const ARM_MS = 6000

/** Does a rule of this name already watch the selected mode? A 'both' rule covers paper and live. */
export function watchdogTemplateAppliedIn(existing: ExistingRule[], name: string, mode: WatchdogMode): boolean {
  return existing.some((r) => r.name === name && (r.mode === mode || r.mode === "both"))
}

export function WatchdogTemplateGallery({ existing, busy, onApply, onApplyRecipe, onCustomize, accounts }: Props) {
  const [tab, setTab] = useState<Tab>("basic")
  const [mode, setMode] = useState<WatchdogMode>("paper")
  const [accountScope, setAccountScope] = useState<AccountScope>("any")
  // Only one live apply is ever armed; it disarms itself after ARM_MS, and any
  // change to the terms it was armed under disarms it too, so the confirming
  // click always creates what the arming click saw.
  const [armedId, setArmedId] = useState<string | null>(null)
  const [inFlightId, setInFlightId] = useState<string | null>(null)

  useEffect(() => {
    if (!armedId) return
    const timer = setTimeout(() => setArmedId(null), ARM_MS)
    return () => clearTimeout(timer)
  }, [armedId])

  const disarmThen = <T,>(set: (v: T) => void) => (v: T) => {
    setArmedId(null)
    set(v)
  }

  const isApplied = useCallback((t: WatchdogTemplate) => watchdogTemplateAppliedIn(existing, t.name, mode), [existing, mode])
  const blocker = (t: WatchdogTemplate) => watchdogTemplateBlocker(t, mode, accountScope)
  const needsArm = mode !== "paper"

  const requestApply = (id: string, fn: () => Promise<void>) => {
    if (needsArm && armedId !== id) {
      setArmedId(id)
      return
    }
    setArmedId(null)
    setInFlightId(id)
    void fn().finally(() => setInFlightId(null))
  }

  const opts: ApplyOptions = { mode, accounts: accountScope }
  const active = TABS.find((t) => t.value === tab) ?? TABS[0]

  return (
    <div className="rounded-[18px] bg-panel p-4 space-y-4">
      <div className="space-y-2">
        <TierTabs tabs={TABS} value={tab} onChange={disarmThen(setTab)} />
        <p className="text-[11.5px] text-muted-foreground">{active.blurb}</p>
      </div>

      <div className="rounded-2xl bg-elevated p-3 space-y-2.5">
        <Label className="text-[12.5px] font-semibold">Apply to</Label>
        <WatchdogModeSelect value={mode} onChange={disarmThen(setMode)} disabled={busy} />
        <WatchdogAccountScope
          accounts={accounts}
          value={accountScope}
          onChange={disarmThen(setAccountScope)}
          disabled={busy}
          mode={mode}
          ariaLabel="Accounts the applied rule covers"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tab === "recipes"
          ? WATCHDOG_RECIPES.map((r) => (
              <RecipeCard
                key={r.id}
                recipe={r}
                isApplied={isApplied}
                blocker={blocker}
                armed={armedId === r.id}
                inFlight={inFlightId === r.id}
                busy={busy}
                onApply={() => requestApply(r.id, () => onApplyRecipe(r, opts))}
              />
            ))
          : watchdogTemplatesByTier(tab).map((t) => (
              <TemplateCard
                key={t.id}
                template={t}
                applied={isApplied(t)}
                blocker={blocker(t)}
                armed={armedId === t.id}
                inFlight={inFlightId === t.id}
                busy={busy}
                onApply={() => requestApply(t.id, () => onApply(t, opts))}
                onCustomize={() => onCustomize(t, opts)}
              />
            ))}
      </div>
    </div>
  )
}

/** Why Apply is unavailable, in the button's own slot. */
function BlockedButton({ reason }: { reason: string }) {
  return (
    <Button variant="secondary" size="sm" disabled className="h-8 text-xs" title={reason}>
      {reason}
    </Button>
  )
}

function TemplateCard({
  template: t,
  applied,
  blocker,
  armed,
  inFlight,
  busy,
  onApply,
  onCustomize,
}: {
  template: WatchdogTemplate
  applied: boolean
  blocker: string | null
  armed: boolean
  inFlight: boolean
  busy: boolean
  onApply: () => void
  onCustomize: () => void
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl bg-elevated p-3.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={TIER_VARIANT[t.tier]} className="text-micro uppercase tracking-wide">
          {WATCHDOG_TIERS[t.tier].label}
        </Badge>
        <Badge variant="secondary" className="text-micro">
          {kindLabel(t.kind)}
        </Badge>
        {applied && (
          <span className="ml-auto inline-flex items-center gap-1 text-meta font-semibold text-primary">
            <Check className="h-3 w-3" aria-hidden="true" /> Applied
          </span>
        )}
      </div>
      <div>
        <p className="text-[13px] font-semibold text-foreground">{t.label}</p>
        <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{t.blurb}</p>
      </div>
      <p className="text-[11.5px] font-mono leading-snug text-foreground/90">{t.rule}</p>
      {t.notify.channels.length === 0 && (
        <div>
          <Badge variant="secondary" className="text-micro" title="No in-app alert — actions land in the history only">
            silent
          </Badge>
        </div>
      )}
      <WhyDisclosure text={t.why} />
      <div className="mt-auto flex flex-wrap items-center justify-end gap-1.5 pt-1">
        <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={onCustomize} disabled={busy}>
          Customize
        </Button>
        {blocker && !applied ? (
          <BlockedButton reason={blocker} />
        ) : (
          <ApplyButton
            applied={applied}
            armed={armed}
            inFlight={inFlight}
            busy={busy}
            label="Apply"
            armedLabel={ARMED_LABEL}
            onClick={onApply}
          />
        )}
      </div>
    </div>
  )
}

function RecipeCard({
  recipe: r,
  isApplied,
  blocker,
  armed,
  inFlight,
  busy,
  onApply,
}: {
  recipe: WatchdogRecipe
  isApplied: (t: WatchdogTemplate) => boolean
  blocker: (t: WatchdogTemplate) => string | null
  armed: boolean
  inFlight: boolean
  busy: boolean
  onApply: () => void
}) {
  const members = watchdogRecipeTemplates(r)
  const allApplied = members.length > 0 && members.every(isApplied)
  const pending = members.filter((t) => !isApplied(t))
  const packBlocker = pending.length > 0 && pending.every((t) => blocker(t)) ? blocker(pending[0]) : null
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl bg-elevated p-3.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={TIER_VARIANT[r.tier]} className="text-micro uppercase tracking-wide">
          {WATCHDOG_TIERS[r.tier].label}
        </Badge>
        <Badge variant="secondary" className="text-micro">
          <Package aria-hidden="true" />
          <span className="font-mono">{members.length}</span> rules
        </Badge>
      </div>
      <div>
        <p className="text-[13px] font-semibold text-foreground">{r.label}</p>
        <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{r.blurb}</p>
      </div>
      <ul className="space-y-1.5">
        {members.map((t) => {
          const applied = isApplied(t)
          const why = applied ? null : blocker(t)
          return (
            <li key={t.id} className="flex items-start gap-2 rounded-[10px] bg-chip px-2 py-1.5">
              <span className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", applied ? "text-primary" : "text-muted-foreground/40")} aria-hidden="true">
                <Check className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-[11.5px] font-semibold text-foreground">
                  {t.label}
                  {applied && <span className="ml-1.5 text-micro font-semibold text-primary">applied</span>}
                  {why && <span className="ml-1.5 text-micro font-semibold text-accent-amber">skipped — {why}</span>}
                </p>
                <p className="text-meta font-mono leading-snug text-muted-foreground">{t.rule}</p>
              </div>
            </li>
          )
        })}
      </ul>
      <WhyDisclosure text={r.why} />
      <div className="mt-auto flex flex-wrap items-center justify-end pt-1">
        {packBlocker ? (
          <BlockedButton reason={packBlocker} />
        ) : (
          <ApplyButton
            applied={allApplied}
            armed={armed}
            inFlight={inFlight}
            busy={busy}
            label="Apply pack"
            armedLabel={ARMED_LABEL}
            onClick={onApply}
          />
        )}
      </div>
    </div>
  )
}
