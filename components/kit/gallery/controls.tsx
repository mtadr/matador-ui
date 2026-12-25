'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { EarningsCapSlider, DEFAULT_CAP_POSITION } from '@/components/earnings-cap-slider';
import { Specimen } from '@/components/kit/gallery/specimen';
import { TransactionModeToggle, type TransactionMode } from '@/components/transaction-mode-toggle';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SegmentedToggle } from '@/components/ui/segmented-toggle';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

export function Actions() {
  return (
    <>
      <Specimen name="Button styles" file="components/ui/button.tsx">
        <Button>Primary</Button><Button variant="secondary">Secondary</Button><Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button><Button variant="destructive">Destructive</Button><Button variant="link">Link</Button>
      </Specimen>
      <Specimen name="Button sizes" file="components/ui/button.tsx">
        <Button size="sm">Small</Button><Button>Default</Button><Button size="lg">Large</Button>
        <Button><Plus />With icon</Button><Button size="icon" variant="secondary" aria-label="Delete"><Trash2 /></Button><Button disabled>Disabled</Button>
      </Specimen>
    </>
  );
}

export function Inputs() {
  return (
    <>
      <Specimen name="Text fields" file="components/ui/input.tsx" className="flex-col items-stretch gap-3">
        <div className="space-y-1.5"><Label htmlFor="demo-name">Name</Label><Input id="demo-name" placeholder="e.g. Morning SPY" /></div>
        <div className="space-y-1.5"><Label htmlFor="demo-off">Turned off</Label><Input id="demo-off" disabled value="Cannot be changed" readOnly /></div>
      </Specimen>
      <Specimen name="List and long text" file="components/ui/select.tsx, textarea.tsx" className="flex-col items-stretch gap-3">
        <Select defaultValue="spy">
          <SelectTrigger aria-label="Symbol"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="spy">SPY</SelectItem><SelectItem value="qqq">QQQ</SelectItem><SelectItem value="nvda">NVDA</SelectItem></SelectContent>
        </Select>
        <Textarea aria-label="Note" placeholder="What did you learn today?" rows={3} />
      </Specimen>
    </>
  );
}

export function Choices() {
  const [on, setOn] = useState(true);
  const [checked, setChecked] = useState(true);
  const [mode, setMode] = useState<TransactionMode>('all');
  const [range, setRange] = useState<'day' | 'week' | 'month'>('week');
  const [cap, setCap] = useState(DEFAULT_CAP_POSITION);
  return (
    <>
      <Specimen name="Switch and checkbox" file="components/ui/switch.tsx, checkbox.tsx" className="gap-6">
        <Label className="flex items-center gap-2"><Switch checked={on} onCheckedChange={setOn} />{on ? 'On' : 'Off'}</Label>
        <Label className="flex items-center gap-2"><Checkbox checked={checked} onCheckedChange={(v) => setChecked(v === true)} />Remember me</Label>
      </Specimen>
      <Specimen name="Toggles" file="components/ui/segmented-toggle.tsx">
        <TransactionModeToggle value={mode} onChange={setMode} />
        <SegmentedToggle ariaLabel="Range" value={range} onChange={setRange} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }]} />
      </Specimen>
      <Specimen name="Tabs" file="components/ui/tabs.tsx" className="block">
        <Tabs defaultValue="open">
          <TabsList><TabsTrigger value="open">Open</TabsTrigger><TabsTrigger value="closed">Closed</TabsTrigger></TabsList>
          <TabsContent value="open" className="pt-2 text-sm text-muted-foreground">Trades that are still open.</TabsContent>
          <TabsContent value="closed" className="pt-2 text-sm text-muted-foreground">Trades that are done.</TabsContent>
        </Tabs>
      </Specimen>
      <Specimen name="Company size slider" file="components/earnings-cap-slider.tsx" className="block"><EarningsCapSlider position={cap} onChange={setCap} /></Specimen>
    </>
  );
}
