'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

type Period = 'monthly' | 'yearly';

/** Placeholder plans. Put your own names, prices and features here. */
const PLANS = [
  { id: 'starter', name: 'Starter', price: { monthly: 0, yearly: 0 }, tag: null, about: 'Learn the screens', features: ['Paper trading', 'Trading journal', 'One account'], card: 'bg-panel', accent: 'text-primary', button: 'bg-[rgba(62,215,140,0.14)] text-primary hover:bg-[rgba(62,215,140,0.22)]' },
  { id: 'pro', name: 'Pro', price: { monthly: 20, yearly: 16 }, tag: 'MOST POPULAR', about: 'For active traders', features: ['Everything in Starter', 'Trading strategies', 'Trade replay', 'More accounts'], card: 'card-tint-purple', accent: 'text-accent-purple', button: 'bg-[rgba(192,132,252,0.14)] text-accent-purple hover:bg-[rgba(192,132,252,0.22)]' },
  { id: 'team', name: 'Team', price: { monthly: 50, yearly: 40 }, tag: null, about: 'For a trading group', features: ['Everything in Pro', 'Shared journals', 'Priority support'], card: 'card-tint-amber', accent: 'text-accent-amber', button: 'bg-[rgba(234,179,8,0.14)] text-accent-amber hover:bg-[rgba(234,179,8,0.22)]' },
];

const PERIODS: Array<[Period, string]> = [['monthly', 'Monthly billing'], ['yearly', 'Annual billing']];

export function BillingTab() {
  const [period, setPeriod] = useState<Period>('yearly');
  const [current, setCurrent] = useState('starter');
  return (
    <div className="space-y-8">
      <p className="rounded-[18px] bg-panel px-6 py-4 text-sm text-muted-foreground">
        <strong className="font-semibold text-foreground">Sample plans.</strong> Nothing is for sale here, and no card is ever asked for.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <div className="inline-flex rounded-xl bg-panel p-1">
          {PERIODS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setPeriod(id)}
              aria-pressed={period === id}
              className={`rounded-[10px] px-5 py-2 text-sm font-semibold transition-colors ${period === id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="rounded-full bg-[rgba(62,215,140,0.12)] px-3 py-1.5 text-sm font-semibold text-primary">Save 20%</span>
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {PLANS.map((plan) => (
          <Card key={plan.id} className={`relative overflow-hidden rounded-[20px] ${plan.card}`}>
            {plan.tag && <span className="absolute right-4 top-4 rounded-full bg-accent-purple px-3 py-1.5 text-micro font-bold tracking-[0.07em] text-[#2a1052]">{plan.tag}</span>}
            <CardContent className="p-7">
              <h2 className="mb-4 text-2xl font-extrabold tracking-[-0.02em]">{plan.name}</h2>
              <p className="flex items-end gap-1">
                <span className="font-mono text-5xl font-bold tracking-tight">${plan.price[period]}</span>
                <span className="pb-1.5 text-muted-foreground">/mo</span>
              </p>
              <p className="mb-5 mt-3 text-muted-foreground">{plan.about}</p>
              <Button
                disabled={current === plan.id}
                onClick={() => setCurrent(plan.id)}
                className={`mb-6 h-11 w-full rounded-[13px] font-bold ${current === plan.id ? 'bg-[rgba(62,215,140,0.12)] text-primary disabled:opacity-100' : plan.button}`}
              >
                {current === plan.id ? 'Current plan' : `Choose ${plan.name}`}
              </Button>
              <ul className="space-y-2.5">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-center gap-2.5 text-sm"><Check className={`h-4 w-4 shrink-0 ${plan.accent}`} />{feature}</li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
