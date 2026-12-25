'use client';

/** Order, position and system counts from `GET /api/metrics`. */
import { useState, useEffect, useCallback, useRef } from 'react';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Loader2,
  RefreshCw,
  AlertCircle,
  Receipt,
  Briefcase,
  ShieldAlert,
  ListChecks,
} from 'lucide-react';
interface PlatformMetrics {
  generatedAt: string;
  orders: { total: number; last24h: number; filled: number; filled24h: number; working: number; live: number; paper: number; fillRate: number; lastFilledAt: string | null };
  positions: { open: number; closed: number; closed24h: number; wins: number; losses: number; winRate: number; estimatedRealizedPnl: number; avgEstimatedPnl: number };
  audit: { events24h: number; errors24h: number; errorRate: number };
  queue: { pending: number; processing: number; failed: number };
}

const pct = (value: number): string => `${(value * 100).toFixed(1)}%`;

const money = (value: number): string =>
  `${value < 0 ? '-' : ''}$${Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const dateTime = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleString() : '—';

interface StatProps {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'default' | 'positive' | 'negative' | 'warning';
}

function Stat({ label, value, hint, tone = 'default' }: StatProps) {
  const toneClass =
    tone === 'positive'
      ? 'text-primary'
      : tone === 'negative'
        ? 'text-destructive'
        : tone === 'warning'
          ? 'text-accent-amber'
          : '';
  return (
    <div className="rounded-2xl bg-elevated p-4">
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{label}</div>
      <div className={`mt-1 text-2xl font-bold font-mono tracking-tight ${toneClass}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

export default function MetricsPage() {
  const [metrics, setMetrics] = useState<PlatformMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { abortableFetch } = useAbortableFetch();
  // Generation counter for fetchMetrics — see the comment on that function.
  const fetchIdRef = useRef(0);

  // Fetch metrics. Runs can overlap (mount fetch vs. manual refresh); the
  // newest run supersedes the old one per URL key, so only the newest run may
  // commit state — a superseded run's `finally` would otherwise clear the
  // loading flag over empty data.
  const fetchMetrics = useCallback(async () => {
    const fetchId = ++fetchIdRef.current;
    try {
      setIsLoading(true);
      setError(null);
      const res = await abortableFetch('/api/metrics');
      if (!res.ok) {
        throw new Error(`Request failed (${res.status})`);
      }
      const data = (await res.json()) as PlatformMetrics;
      if (fetchIdRef.current === fetchId) setMetrics(data);
    } catch (err) {
      if (isAbortError(err)) return;
      if (fetchIdRef.current === fetchId) {
        setError('Failed to load metrics. Please try again.');
      }
      console.error('Error fetching metrics:', err);
    } finally {
      if (fetchIdRef.current === fetchId) setIsLoading(false);
    }
  }, [abortableFetch]);

  useEffect(() => {
    fetchMetrics();
  }, [fetchMetrics]);

  const o = metrics?.orders;
  const p = metrics?.positions;
  const a = metrics?.audit;
  const q = metrics?.queue;

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Metrics</h1>
            <p className="text-muted-foreground">
              Your account&apos;s platform metrics
              {metrics?.generatedAt && (
                <span className="ml-2 text-xs">
                  · generated {dateTime(metrics.generatedAt)}
                </span>
              )}
            </p>
          </div>
          <Button variant="outline" onClick={fetchMetrics} disabled={isLoading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {isLoading && !metrics ? (
          <div className="flex items-center justify-center py-24">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : metrics ? (
          <div className="space-y-6">
            {/* Orders */}
            <Card>
              <CardHeader className="flex flex-row items-center gap-2 pb-2">
                <Receipt className="h-4 w-4 text-muted-foreground" />
                <CardTitle className="text-base">Orders</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Stat label="Total" value={o!.total} />
                  <Stat label="Last 24h" value={o!.last24h} />
                  <Stat label="Filled" value={o!.filled} hint={`${o!.filled24h} in last 24h`} />
                  <Stat label="Working" value={o!.working} tone={o!.working > 0 ? 'warning' : 'default'} />
                  <Stat label="Fill rate" value={pct(o!.fillRate)} />
                  <Stat label="Live" value={o!.live} />
                  <Stat label="Paper" value={o!.paper} />
                  <Stat label="Last fill" value={dateTime(o!.lastFilledAt)} />
                </div>
              </CardContent>
            </Card>

            {/* Positions */}
            <Card>
              <CardHeader className="flex flex-row items-center gap-2 pb-2">
                <Briefcase className="h-4 w-4 text-muted-foreground" />
                <CardTitle className="text-base">Positions</CardTitle>
                <CardDescription className="ml-auto text-xs">
                  P&amp;L is a mark-to-close estimate, not a ledger figure
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Stat label="Open" value={p!.open} />
                  <Stat label="Closed" value={p!.closed} hint={`${p!.closed24h} in last 24h`} />
                  <Stat label="Wins" value={p!.wins} tone="positive" />
                  <Stat label="Losses" value={p!.losses} tone="negative" />
                  <Stat label="Win rate" value={pct(p!.winRate)} />
                  <Stat
                    label="Est. realized P&L"
                    value={money(p!.estimatedRealizedPnl)}
                    tone={p!.estimatedRealizedPnl >= 0 ? 'positive' : 'negative'}
                  />
                  <Stat
                    label="Avg est. P&L"
                    value={money(p!.avgEstimatedPnl)}
                    tone={p!.avgEstimatedPnl >= 0 ? 'positive' : 'negative'}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Audit + Queue side by side on wide screens */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader className="flex flex-row items-center gap-2 pb-2">
                  <ShieldAlert className="h-4 w-4 text-muted-foreground" />
                  <CardTitle className="text-base">Audit (last 24h)</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-3 gap-3">
                    <Stat label="Events" value={a!.events24h} />
                    <Stat label="Errors" value={a!.errors24h} tone={a!.errors24h > 0 ? 'negative' : 'default'} />
                    <Stat label="Error rate" value={pct(a!.errorRate)} tone={a!.errorRate > 0.05 ? 'warning' : 'default'} />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center gap-2 pb-2">
                  <ListChecks className="h-4 w-4 text-muted-foreground" />
                  <CardTitle className="text-base">Job queue</CardTitle>
                  <CardDescription className="ml-auto text-xs">Current worker process</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-3 gap-3">
                    <Stat label="Pending" value={q!.pending} tone={q!.pending > 0 ? 'warning' : 'default'} />
                    <Stat label="Processing" value={q!.processing} />
                    <Stat label="Failed" value={q!.failed} tone={q!.failed > 0 ? 'negative' : 'default'} />
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
