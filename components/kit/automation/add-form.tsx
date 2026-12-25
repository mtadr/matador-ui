'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

export const selectClass = 'h-10 w-full rounded-xl bg-input px-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50';

export function FormField({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return <div className="space-y-1.5"><Label htmlFor={htmlFor} className="text-xs">{label}</Label>{children}</div>;
}

/** The panel a "New" button opens. `onSave` gets the fields by name and says whether it worked. */
export function AddForm({ children, note, action, onSave, onClose }: {
  children: ReactNode; note: string; action: string; onSave: (fields: Record<string, string>) => Promise<boolean>; onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = Object.fromEntries([...new FormData(event.currentTarget)].map(([k, v]) => [k, String(v)]));
    setSaving(true);
    const ok = await onSave(fields);
    setSaving(false);
    if (ok) onClose();
  };
  return (
    <form onSubmit={submit} className="space-y-4 rounded-[18px] bg-panel p-4">
      <div className="grid gap-3 sm:grid-cols-3">{children}</div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{note}</p>
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          <Button type="submit" size="sm" disabled={saving}>{action}</Button>
        </div>
      </div>
    </form>
  );
}
