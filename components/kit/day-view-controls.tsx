import { ArrowDownWideNarrow, ArrowUpNarrowWide } from 'lucide-react';

export type SortOrder = 'newest' | 'oldest';

/** Day-view layouts: in the order the trades happened, or grouped by symbol. */
export type ActivityLayout = 'timeline' | 'grouped';

export const ACTIVITY_LAYOUT_OPTIONS: { value: ActivityLayout; label: string; title: string }[] = [
  { value: 'timeline', label: 'Timeline', title: 'In the order they happened' },
  { value: 'grouped', label: 'By symbol', title: 'Grouped by symbol, ranked by P&L' },
];

export function SortOrderToggle({ order, onChange }: { order: SortOrder; onChange: (order: SortOrder) => void }) {
  const newest = order === 'newest';
  const Icon = newest ? ArrowDownWideNarrow : ArrowUpNarrowWide;
  return (
    <button
      type="button"
      onClick={() => onChange(newest ? 'oldest' : 'newest')}
      className="flex items-center gap-1.5 rounded-lg bg-chip px-2 py-1 text-[11px] font-semibold text-muted-foreground hover:bg-hover hover:text-foreground transition-colors"
      title="Sort by entry time"
    >
      <Icon className="h-3.5 w-3.5" />
      {newest ? 'Newest first' : 'Oldest first'}
    </button>
  );
}
