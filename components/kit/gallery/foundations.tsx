import { Specimen } from '@/components/kit/gallery/specimen';
import { AccountTag, CountChip, ModeChip, ScopeChip, StatusChip } from '@/components/strategies/section-ui';
import { Badge } from '@/components/ui/badge';

const SURFACES = [['background', 'bg-background'], ['panel', 'bg-panel'], ['elevated', 'bg-elevated'], ['hover', 'bg-hover'], ['chip', 'bg-chip']];
const ACCENTS = [
  ['primary, up, live', 'bg-primary'], ['destructive, down', 'bg-destructive'], ['blue, paper', 'bg-accent-blue'], ['amber', 'bg-accent-amber'],
  ['purple', 'bg-accent-purple'], ['cyan', 'bg-accent-cyan'], ['pink', 'bg-accent-pink'],
];

const swatches = (colors: string[][]) => colors.map(([name, fill]) => (
  <div key={name} className="w-[104px] space-y-1.5">
    <div className={`h-14 rounded-xl ring-1 ring-inset ring-white/5 ${fill}`} />
    <p className="text-micro text-muted-foreground">{name}</p>
  </div>
));

export function Colors() {
  return (
    <>
      <Specimen name="Surfaces, back to front" file="app/globals.css" className="items-start">{swatches(SURFACES)}</Specimen>
      <Specimen name="Accents" file="app/globals.css" className="items-start">{swatches(ACCENTS)}</Specimen>
    </>
  );
}

export function Type() {
  return (
    <Specimen name="Text sizes" file="app/globals.css" wide className="flex-col items-start gap-3">
      <p className="text-4xl font-extrabold tracking-[-0.03em]">Page title</p>
      <p className="text-xl font-bold tracking-tight">Section title</p>
      <p className="text-sm">Body text for sentences and lists.</p>
      <p className="text-xs text-muted-foreground">Quiet text for notes and hints.</p>
      <p className="text-micro font-semibold uppercase tracking-[0.08em] text-card-sub">Group label</p>
      <p className="font-mono text-sm">SPY 610.46 <span className="text-primary">+1.24%</span> <span className="text-destructive">−$38.00</span></p>
    </Specimen>
  );
}

export function Labels() {
  return (
    <>
      <Specimen name="Badge" file="components/ui/badge.tsx">
        {(['default', 'secondary', 'destructive', 'outline', 'purple', 'blue', 'amber', 'cyan', 'solid'] as const).map((v) => <Badge key={v} variant={v}>{v}</Badge>)}
      </Specimen>
      <Specimen name="Trading chips" file="components/strategies/section-ui.tsx">
        <ModeChip mode="paper" /><ModeChip mode="live" /><ModeChip mode="both" />
        <StatusChip tone="neutral">Running</StatusChip><StatusChip tone="warn">Advises</StatusChip><StatusChip tone="block">Blocks</StatusChip>
        <ScopeChip>All accounts</ScopeChip><CountChip>3 on</CountChip><AccountTag account="PAPER-DEMO-01" color="#60a5fa" />
      </Specimen>
    </>
  );
}
