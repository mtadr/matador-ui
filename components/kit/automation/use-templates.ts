'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import type { AccountScope, WatchdogMode } from '@/lib/kit/order-types';
import {
  checkRecipeTemplates, watchdogRecipeTemplates, watchdogTemplateBlocker,
  type CheckTemplate, type RuleRecipe, type RuleTemplate, type WatchdogTemplate,
} from '@/lib/kit/rule-templates';
import type { RuleArea, SampleRule } from '@/lib/kit/rules';

interface ApplyTo {
  mode: WatchdogMode;
  accounts: AccountScope;
}

/** A template on its way to the New rule form. */
export interface RuleDraft {
  key: number;
  kind: string;
  name: string;
  value: number;
  /** What the form has no field for, sent along with it. */
  extra: Record<string, unknown>;
  /** The same, in words. */
  covers: string;
}

type Send = (method: string, url: string, body?: Record<string, unknown>, done?: string) => Promise<boolean>;

const extras = (t: RuleTemplate | CheckTemplate, to: ApplyTo): Record<string, unknown> => ({
  mode: to.mode, accounts: to.accounts, ...('params' in t ? { blocks: t.params.blocks, advice: t.params.advice } : {}),
});

const MODE_WORDS: Record<WatchdogMode, string> = { paper: 'paper trades', live: 'live trades', both: 'paper and live trades' };

const covers = (to: ApplyTo): string =>
  `Covers ${MODE_WORDS[to.mode]} in ${typeof to.accounts === 'string' ? 'all accounts' : to.accounts.join(', ')}.`;

/** What the Templates button and both galleries need: apply one, apply a pack, or fill the form. */
export function useTemplates(area: RuleArea, rules: SampleRule[], send: Send, openForm: () => void) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<RuleDraft | null>(null);

  const create = (t: RuleTemplate, to: ApplyTo, done?: string) =>
    send('POST', `rules/${area}`, { kind: t.kind, name: t.name, value: t.value, ...extras(t, to) }, done);

  const apply = async (t: RuleTemplate, to: ApplyTo) => {
    setBusy(true);
    try { await create(t, to, `${t.name} is on`); } finally { setBusy(false); }
  };

  const applyPack = async (label: string, pack: RuleTemplate[], to: ApplyTo) => {
    const has = (t: RuleTemplate) => rules.some((r) => r.name === t.name && (r.mode === to.mode || r.mode === 'both'));
    const missing = pack.filter((t) => !has(t));
    setBusy(true);
    try {
      let added = 0;
      for (const t of missing) if (await create(t, to)) added += 1;
      if (added) toast.success(`${label}: ${added} ${added === 1 ? 'rule' : 'rules'} added`);
    } finally { setBusy(false); }
  };

  const customize = (t: RuleTemplate, to: ApplyTo) => {
    setDraft({ key: Date.now(), kind: t.kind, name: t.name, value: t.value, extra: extras(t, to), covers: covers(to) });
    openForm();
  };

  return {
    open, busy, draft,
    toggle: () => setOpen((v) => !v),
    clearDraft: () => setDraft(null),
    watchdog: {
      onApply: apply,
      onCustomize: customize,
      onApplyRecipe: (r: RuleRecipe, to: ApplyTo) =>
        applyPack(r.label, watchdogRecipeTemplates(r).filter((t: WatchdogTemplate) => !watchdogTemplateBlocker(t, to.mode, to.accounts)), to),
    },
    checks: {
      onApply: apply,
      onCustomize: customize,
      onApplyRecipe: (r: RuleRecipe, to: ApplyTo) => applyPack(r.label, checkRecipeTemplates(r), to),
    },
  };
}
