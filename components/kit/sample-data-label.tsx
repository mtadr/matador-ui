import { FlaskConical } from 'lucide-react';

/** On every screen: nothing in the kit is a real account, price or result. */
export function SampleDataLabel() {
  return (
    <div
      role="note"
      className="flex items-center justify-center gap-2 bg-[rgba(96,165,250,0.10)] px-3 py-1.5 text-center text-xs text-accent-blue md:min-h-8 md:py-0"
    >
      <FlaskConical className="h-3.5 w-3.5 shrink-0" />
      <span>
        <strong className="font-semibold">Sample data.</strong> Prices, accounts, trades and notes are made up. Changes reset when you reload.
      </span>
    </div>
  );
}
