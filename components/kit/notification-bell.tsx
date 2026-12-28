'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, FlaskConical } from 'lucide-react';
import { cn } from '@/lib/utils';

const BUBBLE = {
  right: 'left-[4.5rem] bottom-[4.5rem] w-72',
  up: 'right-2 mb-2 above-mobile-nav w-72',
};

/** The bell by the profile picture. Its bubble says that nothing in the kit is a real account, price or result. */
export function NotificationBell({ direction }: { direction: 'right' | 'up' }) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(true);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const toggle = () => {
    setOpen((v) => !v);
    setUnread(false);
  };
  return (
    <>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={unread ? 'Notifications, 1 new' : 'Notifications'}
        className={cn(
          'text-muted-foreground transition-colors',
          direction === 'right' && 'flex h-11 w-11 items-center justify-center rounded-xl hover:bg-hover hover:text-foreground',
          direction === 'up' && 'flex w-9 shrink-0 items-center justify-center',
          open && 'text-foreground',
        )}
      >
        <span className="relative">
          <Bell className="h-5 w-5" />
          {unread && (
            <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-white">
              1
            </span>
          )}
        </span>
      </button>
      {open && <Bubble direction={direction} onClose={() => setOpen(false)} />}
    </>
  );
}

function Bubble({ direction, onClose }: { direction: 'right' | 'up'; onClose: () => void }) {
  return createPortal(
    <>
      <div className="fixed inset-0 z-[99]" onClick={onClose} />
      <div role="dialog" aria-label="Notifications" className={cn('fixed z-[100] rounded-2xl bg-popover p-4 shadow-xl shadow-black/40', BUBBLE[direction])}>
        {direction === 'right' && <span className="absolute -left-1.5 bottom-4 h-3 w-3 rotate-45 bg-popover" />}
        <div className="flex items-start gap-3 text-xs leading-relaxed text-muted-foreground">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-accent-blue" />
          <p>
            <strong className="font-semibold text-foreground">Sample data.</strong> Prices, accounts, trades and notes are made for demo. Changes reset when you reload.
          </p>
        </div>
      </div>
    </>,
    document.body,
  );
}
