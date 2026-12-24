import React from 'react';
import { hardCloseLabel, hardCloseTimes, softWindowEnds, windowEndPolicy, type EntryWindow } from '@/lib/entryWindows';

/**
 * Says, under the window-end control, which ends close positions and which let
 * them ride. A position's close time is stamped when it opens (lib/exitPlan.ts),
 * so a change here need not reach one that is already open.
 */
export function WindowEndNote({ windows }: { windows: readonly EntryWindow[] }) {
  const policy = windowEndPolicy(windows);
  return (
    <p className="text-micro leading-snug text-muted-foreground mt-1.5">
      {policy === 'soft' ? (
        <>
          <strong className="text-foreground">Soft close.</strong> Positions ride past the window; exit via the
          next close signal, stop-loss, or take-profit.
        </>
      ) : (
        <>
          <strong className="text-foreground">{hardCloseLabel(windows)}.</strong> Every open position of this
          strategy is closed {hardCloseTimes(windows).length > 1 ? 'at each of these times' : 'then'}.
          {policy === 'mixed' && <> Positions ride past {softWindowEnds(windows).join(', ')}.</>}
        </>
      )}{' '}
      A position already open may keep the close time it opened with.
    </p>
  );
}
