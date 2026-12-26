"use client"

import { useCallback, useEffect, useState } from "react"
import { Check, Package } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { ApplyButton, TierTabs, WhyDisclosure, type GalleryTab } from "@/components/template-gallery-parts"
import { WatchdogAccountScope } from "@/components/watchdog-account-scope"
import { CheckModeSelect } from "@/components/check-mode-select"
import { AdviceBadge, EnforcedChip, TIER_VARIANT } from "@/components/kit/automation/check-chips"
import type { AccountActivity, AccountScope, WatchdogMode } from "@/lib/kit/order-types"
import { describeCheckGate, describeCheckScope } from "@/lib/kit/rule-templates"
import {
  CHECK_RECIPES,
  CHECK_TIERS,
  isCheckTemplateEnforced,
  checkRecipeTemplates,
  checkTemplatesByTier,
  checkTiersInOrder,
} from "@/lib/kit/rule-templates"
import type { CheckRecipe, CheckTemplate, CheckTemplateTier } from "@/lib/kit/rule-templates"

/**
 * The template gallery: ready-made entry checks by tier, plus recipes
 * (packs). One click on Apply creates an advisory template as-is in the mode
 * and account scope the gallery's "Apply to" row carries; an ENFORCED template
 * needs a second click because it will actually block entries. Customize
 * hands the template — and the same mode and scope — to the create form.
 *
 * Everything that persists lives in the host: this component only knows which
 * rules already exist (name + mode) and reports what the user asked for.
 */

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
  /** The member's existing rules — a template whose `name` exists for the selected mode shows as Applied. */
  existing: ExistingRule[]
  /** A create is in flight somewhere: every Apply is disabled. */
  busy: boolean
  onApply: (t: CheckTemplate, opts: ApplyOptions) => Promise<void>
  onApplyRecipe: (r: CheckRecipe, opts: ApplyOptions) => Promise<void>
  onCustomize: (t: CheckTemplate, opts: ApplyOptions) => void
  accounts: AccountActivity[]
  /** Offer the admin-only "All members" scope. */
  allowAllMembers?: boolean
}

type Tab = CheckTemplateTier | "recipes"

const TABS: GalleryTab<Tab>[] = [
  ...checkTiersInOrder().map((tier) => ({
    value: tier as Tab,
    label: CHECK_TIERS[tier].label,
    blurb: CHECK_TIERS[tier].blurb,
  })),
  {
    value: "recipes",
    label: "Recipes",
    blurb: "Packs of templates applied together, one after another, skipping any rule you already have.",
  },
]

/** What the confirming click on an armed ENFORCED apply does. */
const ARMED_LABEL = "Confirm — blocks matching entries"

/** How long an armed ENFORCED apply stays armed before it quietly reverts. */
const ARM_MS = 6000

/** Does a rule of this name already watch the selected mode? A 'both' rule covers paper and live. */
export function templateAppliedIn(existing: ExistingRule[], name: string, mode: WatchdogMode): boolean {
  return existing.some((r) => r.name === name && (r.mode === mode || r.mode === "both"))
}

/** The modes a rule of this name already exists for — "Applied (paper)" when the selected mode is not among them. */
function appliedModes(existing: ExistingRule[], name: string): string[] {
  return Array.from(new Set(existing.filter((r) => r.name === name).map((r) => r.mode)))
}

export function CheckTemplateGallery({ existing, busy, onApply, onApplyRecipe, onCustomize, accounts, allowAllMembers }: Props) {
  const [tab, setTab] = useState<Tab>("basic")
  const [mode, setMode] = useState<WatchdogMode>("paper")
  const [accountScope, setAccountScope] = useState<AccountScope>("any")
  // Only one ENFORCED apply is ever armed; it disarms itself after ARM_MS, and
  // any change to the terms it was armed under (mode, accounts, tab) disarms
  // it too, so the confirming click always creates what the arming click saw.
  const [armedId, setArmedId] = useState<string | null>(null)
  const [inFlightId, setInFlightId] = useState<string | null>(null)

  useEffect(() => {
    if (!armedId) return
    const timer = setTimeout(() => setArmedId(null), ARM_MS)
    return () => clearTimeout(timer)
  }, [armedId])

  const selectTab = (next: Tab) => {
    setArmedId(null)
    setTab(next)
  }
  const selectMode = (next: WatchdogMode) => {
    setArmedId(null)
    setMode(next)
  }
  const selectAccountScope = (next: AccountScope) => {
    setArmedId(null)
    setAccountScope(next)
  }

  const isApplied = useCallback((t: CheckTemplate) => templateAppliedIn(existing, t.name, mode), [existing, mode])

  /** Two-step for anything that blocks entries; one step otherwise. */
  const requestApply = (id: string, needsArm: boolean, fn: () => Promise<void>) => {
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
        <TierTabs tabs={TABS} value={tab} onChange={selectTab} />
        <p className="text-[11.5px] text-muted-foreground">{active.blurb}</p>
      </div>

      <ApplyToRow
        mode={mode}
        onMode={selectMode}
        accounts={accounts}
        scope={accountScope}
        onScope={selectAccountScope}
        disabled={busy}
        allowAllMembers={allowAllMembers}
      />

      {tab === "recipes" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CHECK_RECIPES.map((r) => (
            <RecipeCard
              key={r.id}
              recipe={r}
              isApplied={isApplied}
              armed={armedId === r.id}
              inFlight={inFlightId === r.id}
              busy={busy}
              onApply={(needsArm) => requestApply(r.id, needsArm, () => onApplyRecipe(r, opts))}
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {checkTemplatesByTier(tab).map((t) => (
            <TemplateCard
              key={t.id}
              template={t}
              applied={isApplied(t)}
              appliedElsewhere={appliedModes(existing, t.name)}
              armed={armedId === t.id}
              inFlight={inFlightId === t.id}
              busy={busy}
              onApply={() => requestApply(t.id, isCheckTemplateEnforced(t), () => onApply(t, opts))}
              onCustomize={() => onCustomize(t, opts)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

/** Mode + account scope every Apply in the gallery uses. */
function ApplyToRow({
  mode,
  onMode,
  accounts,
  scope,
  onScope,
  disabled,
  allowAllMembers,
}: {
  mode: WatchdogMode
  onMode: (m: WatchdogMode) => void
  accounts: AccountActivity[]
  scope: AccountScope
  onScope: (s: AccountScope) => void
  disabled: boolean
  allowAllMembers?: boolean
}) {
  return (
    <div className="rounded-2xl bg-elevated p-3 space-y-2.5">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <Label className="pt-1.5 text-[12.5px] font-semibold">Apply to</Label>
        <CheckModeSelect
          value={mode}
          onChange={onMode}
          disabled={disabled}
          ariaLabel="Signal modes the applied rule observes"
        />
      </div>
      <WatchdogAccountScope
        accounts={accounts}
        value={scope}
        onChange={onScope}
        disabled={disabled}
        ariaLabel="Accounts the applied rule covers"
        mode={mode}
        allowAllMembers={allowAllMembers}
      />
    </div>
  )
}

function TemplateCard({
  template: t,
  applied,
  appliedElsewhere,
  armed,
  inFlight,
  busy,
  onApply,
  onCustomize,
}: {
  template: CheckTemplate
  applied: boolean
  /** Modes a rule of this name already exists for (shown when the selected mode is not covered). */
  appliedElsewhere: string[]
  armed: boolean
  inFlight: boolean
  busy: boolean
  onApply: () => void
  onCustomize: () => void
}) {
  const scope = describeCheckScope(t.params.scope)
  const ledgerOnly = t.notify.channels.length === 0
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl bg-elevated p-3.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={TIER_VARIANT[t.tier]} className="text-micro uppercase tracking-wide">
          {CHECK_TIERS[t.tier].label}
        </Badge>
        {isCheckTemplateEnforced(t) && <EnforcedChip />}
        {applied ? (
          <span className="ml-auto inline-flex items-center gap-1 text-meta font-semibold text-primary">
            <Check className="h-3 w-3" aria-hidden="true" /> Applied
          </span>
        ) : appliedElsewhere.length > 0 ? (
          <span
            className="ml-auto text-meta font-semibold text-muted-foreground"
            title="A rule of this name exists, but not for the selected mode"
          >
            Applied (<span className="font-mono">{appliedElsewhere.join(", ")}</span>)
          </span>
        ) : null}
      </div>
      <div>
        <p className="text-[13px] font-semibold text-foreground">{t.label}</p>
        <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{t.blurb}</p>
      </div>
      <p className="text-[11.5px] font-mono leading-snug text-foreground/90">{describeCheckGate(t.params.gate)}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <AdviceBadge advice={t.params.advice} />
        {scope && (
          <Badge variant="secondary" className="text-meta font-mono">
            {scope}
          </Badge>
        )}
        {ledgerOnly && (
          <Badge variant="secondary" className="text-micro" title="No in-app alert — the advice lands in the ledger only">
            ledger only
          </Badge>
        )}
      </div>
      <WhyDisclosure text={t.why} />
      <div className="mt-auto flex flex-wrap items-center justify-end gap-1.5 pt-1">
        <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={onCustomize} disabled={busy}>
          Customize
        </Button>
        <ApplyButton applied={applied} armed={armed} inFlight={inFlight} busy={busy} label="Apply" armedLabel={ARMED_LABEL} onClick={onApply} />
      </div>
    </div>
  )
}

function RecipeCard({
  recipe: r,
  isApplied,
  armed,
  inFlight,
  busy,
  onApply,
}: {
  recipe: CheckRecipe
  isApplied: (t: CheckTemplate) => boolean
  armed: boolean
  inFlight: boolean
  busy: boolean
  onApply: (needsArm: boolean) => void
}) {
  const members = checkRecipeTemplates(r)
  const needsArm = members.some(isCheckTemplateEnforced)
  const allApplied = members.length > 0 && members.every(isApplied)
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl bg-elevated p-3.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={TIER_VARIANT[r.tier]} className="text-micro uppercase tracking-wide">
          {CHECK_TIERS[r.tier].label}
        </Badge>
        <Badge variant="secondary" className="text-micro">
          <Package aria-hidden="true" />
          <span className="font-mono">{members.length}</span> rules
        </Badge>
        {needsArm && <EnforcedChip />}
      </div>
      <div>
        <p className="text-[13px] font-semibold text-foreground">{r.label}</p>
        <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{r.blurb}</p>
      </div>
      <ul className="space-y-1.5">
        {members.map((t) => (
          <li key={t.id} className="flex items-start gap-2 rounded-[10px] bg-chip px-2 py-1.5">
            <span className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", isApplied(t) ? "text-primary" : "text-muted-foreground/40")} aria-hidden="true">
              <Check className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11.5px] font-semibold text-foreground">
                {t.label}
                {isApplied(t) && <span className="ml-1.5 text-micro font-semibold text-primary">applied</span>}
              </p>
              <p className="text-meta font-mono leading-snug text-muted-foreground">{describeCheckGate(t.params.gate)}</p>
            </div>
          </li>
        ))}
      </ul>
      <WhyDisclosure text={r.why} />
      <div className="mt-auto flex flex-wrap items-center justify-end pt-1">
        <ApplyButton
          applied={allApplied}
          armed={armed}
          inFlight={inFlight}
          busy={busy}
          label="Apply pack"
          armedLabel={ARMED_LABEL}
          onClick={() => onApply(needsArm)}
        />
      </div>
    </div>
  )
}
