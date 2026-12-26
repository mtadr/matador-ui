import { ShieldAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ADVICE, type Advice, type TemplateTier } from '@/lib/kit/rule-templates';

/** Badge color per tier, the same on both galleries. */
export const TIER_VARIANT: Record<TemplateTier, 'cyan' | 'purple' | 'amber'> = { basic: 'cyan', medium: 'purple', advanced: 'amber' };

/** Marks a check that skips the trade instead of only saying so. */
export function EnforcedChip() {
  return <Badge variant="destructive" className="text-[11px] font-semibold" title="Skips entries that match"><ShieldAlert aria-hidden="true" />Blocks</Badge>;
}

export function AdviceBadge({ advice }: { advice: Advice }) {
  return <Badge variant={ADVICE[advice].variant} className="text-micro">{ADVICE[advice].label}</Badge>;
}
