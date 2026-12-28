'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, ChevronRight, Loader2, ShieldCheck } from 'lucide-react';
import { BrokerMark } from '@/components/kit/onboarding/broker-mark';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { BROKERS, brokerAccounts, type Broker } from '@/lib/kit/brokers';
import { readOnboarding, saveOnboarding, type Experience } from '@/lib/kit/onboarding';
import { cn } from '@/lib/utils';
import { generateAccountColor } from '@/utils/account-utils';

const STEPS = ['welcome', 'terms', 'broker', 'connect', 'accounts', 'complete'] as const;
type Step = (typeof STEPS)[number];

const TITLES: Record<Step, [title: string, text: string]> = {
  welcome: ['Welcome', 'How much have you traded?'],
  terms: ['Before you start', 'Please read these and accept them.'],
  broker: ['Connect your broker', 'Pick where you trade. This is a sample, so nothing is really connected.'],
  connect: ['Allow access', 'A real app would send you to your broker to sign in.'],
  accounts: ['Pick your default account', 'You can change it later on the Accounts page.'],
  complete: ['You are all set', 'Your sample accounts are ready.'],
};

const LEVELS: Array<{ id: Experience; title: string; text: string; tip: string }> = [
  { id: 'new', title: 'I am new', text: 'I have made few trades, or none.', tip: 'Start with one paper trade on the Trade page. Then watch it on Portfolio.' },
  { id: 'some', title: 'I trade sometimes', text: 'I know stocks and basic options.', tip: 'Look at the calendar on your Dashboard, then replay a trade.' },
  { id: 'experienced', title: 'I trade often', text: 'I use options, spreads or my own rules.', tip: 'Open Automation to see strategies, signals and rules.' },
];

const TERMS = [
  'You make your own trading decisions.',
  'Nothing here is financial advice.',
  'You can lose money when you trade, and options can lose all of it.',
  'Paper results do not tell you what will happen with real money.',
  'This is a sample app. Its prices, accounts and trades are made for demo.',
];

const CONNECT_MS = 1_400;

/** Welcome, terms, a pretend broker connection and a default account. */
export function OnboardingFlow() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(useSearchParams().get('step') === 'broker' ? 'broker' : 'welcome');
  const [experience, setExperience] = useState<Experience | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [broker, setBroker] = useState<Broker | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  useEffect(() => setExperience((now) => now ?? readOnboarding()?.experience ?? null), []);

  const finish = (connected: boolean) => {
    saveOnboarding({ experience: experience ?? 'new', brokerId: connected ? broker?.id ?? null : null, account: connected ? account : null });
    setStep('complete');
  };
  const [title, text] = TITLES[step];
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{text}</p>
      </div>
      {step === 'welcome' && (
        <>
          <div role="radiogroup" aria-label="Trading experience" className="space-y-2">
            {LEVELS.map((level) => (
              <Choice key={level.id} picked={experience === level.id} onPick={() => setExperience(level.id)} title={level.title} text={level.text} />
            ))}
          </div>
          <Next disabled={!experience} onClick={() => setStep('terms')} />
        </>
      )}
      {step === 'terms' && (
        <>
          <ul className="list-inside list-disc space-y-1.5 rounded-2xl bg-panel p-4 text-sm text-muted-foreground">
            {TERMS.map((line) => <li key={line}>{line}</li>)}
          </ul>
          <div className="flex items-center gap-2">
            <Checkbox id="terms" checked={accepted} onCheckedChange={(on) => setAccepted(on === true)} />
            <Label htmlFor="terms" className="cursor-pointer text-sm">I understand and accept</Label>
          </div>
          <Next disabled={!accepted} onBack={() => setStep('welcome')} onClick={() => setStep('broker')} />
        </>
      )}
      {step === 'broker' && (
        <>
          <div role="radiogroup" aria-label="Broker" className="grid gap-2 sm:grid-cols-2">
            {BROKERS.map((b) => (
              <Choice key={b.id} picked={broker?.id === b.id} onPick={() => { setBroker(b); setAccount(null); }} title={b.name} icon={<BrokerMark broker={b} size={36} />} />
            ))}
          </div>
          <Next disabled={!broker} onClick={() => setStep('connect')} />
          <Button type="button" variant="ghost" className="w-full" onClick={() => finish(false)}>Skip and use paper accounts</Button>
          <p className="text-xs text-card-sub">These names belong to their owners. None of them made or approved this kit.</p>
        </>
      )}
      {step === 'connect' && broker && <Connect broker={broker} onBack={() => setStep('broker')} onDone={() => setStep('accounts')} />}
      {step === 'accounts' && broker && (
        <>
          <div role="radiogroup" aria-label="Default account" className="space-y-2">
            {brokerAccounts(broker).map(({ number, type }, i) => (
              <Choice
                key={number}
                picked={account === number}
                onPick={() => setAccount(number)}
                title={number}
                text={type}
                mono
                icon={<span className="h-3 w-3 shrink-0 rounded-full" style={{ background: generateAccountColor(number, i) }} />}
              />
            ))}
          </div>
          <Next label="Complete setup" disabled={!account} onBack={() => setStep('broker')} onClick={() => finish(true)} />
        </>
      )}
      {step === 'complete' && (
        <div className="space-y-6">
          <div className="flex items-start gap-3 rounded-2xl bg-[rgba(62,215,140,0.10)] p-4">
            <Check className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <p className="text-sm text-foreground">{LEVELS.find((l) => l.id === experience)?.tip ?? LEVELS[0].tip}</p>
          </div>
          <Button type="button" className="h-12 w-full" onClick={() => router.push('/dashboard')}>Open the dashboard</Button>
        </div>
      )}
      <Progress step={step} />
    </div>
  );
}

/** Pretends to ask the broker for access. There is nothing to type. */
function Connect({ broker, onBack, onDone }: { broker: Broker; onBack: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(onDone, CONNECT_MS);
    return () => clearTimeout(timer);
    // `onDone` is new on every draw. The wait starts once, when the button is pressed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);
  return (
    <>
      <div className="space-y-4 rounded-2xl bg-panel p-5">
        <div className="flex items-center gap-3">
          <BrokerMark broker={broker} size={44} />
          <div>
            <p className="font-semibold text-foreground">{broker.name}</p>
            <p className="text-xs text-muted-foreground">Sample connection</p>
          </div>
        </div>
        <ul className="space-y-2 text-sm text-muted-foreground">
          {['See your accounts and balances', 'See your open trades', 'Send orders you approve'].map((line) => (
            <li key={line} className="flex items-center gap-2"><Check className="h-4 w-4 text-primary" /> {line}</li>
          ))}
        </ul>
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="mt-px h-4 w-4 shrink-0" /> Demo only. The kit contacts no broker and never asks for your password.
        </p>
      </div>
      <div className="flex gap-3">
        <Button type="button" variant="secondary" className="h-12" disabled={busy} onClick={onBack}>Back</Button>
        <Button type="button" className="h-12 flex-1" disabled={busy} onClick={() => setBusy(true)}>
          {busy ? <><Loader2 className="animate-spin" /> Connecting…</> : 'Allow sample access'}
        </Button>
      </div>
    </>
  );
}

interface ChoiceProps { picked: boolean; onPick: () => void; title: string; text?: string; icon?: ReactNode; mono?: boolean }

function Choice({ picked, onPick, title, text, icon, mono }: ChoiceProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={picked}
      onClick={onPick}
      className={cn('flex min-h-14 w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition-colors', picked ? 'bg-[rgba(62,215,140,0.10)]' : 'bg-panel hover:bg-hover')}
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className={cn('block text-sm font-semibold text-foreground', mono && 'font-mono')}>{title}</span>
        {text && <span className="block text-xs text-muted-foreground">{text}</span>}
      </span>
      {picked && <Check className="h-4 w-4 shrink-0 text-primary" />}
    </button>
  );
}

function Next({ label = 'Continue', disabled, onClick, onBack }: { label?: string; disabled: boolean; onClick: () => void; onBack?: () => void }) {
  return (
    <div className="flex gap-3">
      {onBack && <Button type="button" variant="secondary" className="h-12" onClick={onBack}>Back</Button>}
      <Button type="button" className="h-12 flex-1" disabled={disabled} onClick={onClick}>{label} <ChevronRight /></Button>
    </div>
  );
}

function Progress({ step }: { step: Step }) {
  const at = STEPS.indexOf(step);
  return (
    <div role="img" aria-label={`Step ${at + 1} of ${STEPS.length}`} className="flex justify-center gap-2 pt-2">
      {STEPS.map((s, i) => <span key={s} className={cn('h-2 w-2 rounded-full transition-colors', i === at ? 'bg-primary' : i < at ? 'bg-primary/50' : 'bg-chip')} />)}
    </div>
  );
}
