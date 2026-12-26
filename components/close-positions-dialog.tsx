"use client";

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface ClosePositionsRow {
  key: string | number;
  symbol: string;
  quantity: number;
  mark: number | null;
}

export interface PendingUnderlyingClose {
  accountNumber: string;
  nickname: string | null;
  underlying: string;
  rows: ClosePositionsRow[];
  restingOrders: number;
}

/**
 * Confirmation for an underlying close (Portfolio and /trade). Lists every
 * row that will close, because the close reaches every position on the
 * underlying in the account — not only the one that was clicked.
 */
export function ClosePositionsDialog({
  pending,
  onCancel,
  onConfirm,
}: {
  pending: PendingUnderlyingClose | null;
  onCancel: () => void;
  onConfirm: (pending: PendingUnderlyingClose) => void;
}) {
  const count = pending?.rows.length ?? 0;
  return (
    <Dialog open={pending !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Close {pending?.underlying}?</DialogTitle>
          <DialogDescription>
            Closes {count} position{count === 1 ? '' : 's'} on{' '}
            {pending?.underlying} in {pending?.nickname ? `${pending.nickname} (${pending.accountNumber})` : pending?.accountNumber}
            {' '}at the current exit-side quote (bid for longs, ask for shorts).
            {pending && pending.restingOrders > 0 && (
              <> {pending.restingOrders} resting order{pending.restingOrders === 1 ? '' : 's'} on this name will be cancelled first.</>
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1 text-xs">
          {pending?.rows.map((row) => (
            <div key={row.key} className="flex items-center justify-between rounded-xl bg-elevated px-3 py-2">
              <span className="font-mono">{row.symbol}</span>
              <span className="font-mono text-muted-foreground">
                {Math.abs(row.quantity)}x · mark {row.mark === null ? '—' : `$${row.mark.toFixed(2)}`}
              </span>
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>Keep</Button>
          <Button variant="destructive" onClick={() => pending && onConfirm(pending)}>
            {count > 1 ? `Close all ${count}` : `Close ${pending?.underlying}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
