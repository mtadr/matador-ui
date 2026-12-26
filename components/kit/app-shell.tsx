'use client';

import { useEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { observer } from 'mobx-react-lite';
import { AccountPopover, useAccountSwitcher } from '@/components/kit/account-popover';
import logo from '@/components/kit/logo.png';
import { NAV, isActivePath, toggleChat } from '@/components/kit/nav';
import { NotificationBell } from '@/components/kit/notification-bell';
import { UserMenu } from '@/components/kit/user-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useOnScreenKeyboard } from '@/hooks/useOnScreenKeyboard';
import { cn } from '@/lib/utils';

/** Menu on the left on wide screens, along the bottom on phones. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const mainRef = useRef<HTMLElement | null>(null);
  // On phones <main> scrolls, not the page, so a new screen starts at the top by hand.
  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [pathname]);
  return (
    <div className="app-shell min-h-screen flex w-full">
      <LeftRail />
      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col md:block">
        <main ref={mainRef} className="app-shell-main w-full">{children}</main>
      </div>
      <BottomNav />
    </div>
  );
}

const LeftRail = observer(function LeftRail() {
  const pathname = usePathname();
  const { open, setOpen, color } = useAccountSwitcher();
  return (
    <aside className="hidden md:flex flex-col w-16 shrink-0 bg-sidebar sticky top-0 h-screen">
      <div className="flex h-16 items-center justify-center">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="relative h-11 w-11" aria-label="Switch account">
          <Image src={logo} alt="" width={44} height={44} unoptimized priority />
          <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-sidebar" style={{ background: color }} />
        </button>
        {open && <AccountPopover onClose={() => setOpen(false)} direction="right" />}
      </div>
      <nav className="flex flex-1 flex-col items-center gap-1 py-2" aria-label="Main">
        {NAV.map(({ title, url, icon: Icon }) => (
          <Tooltip key={url}>
            <TooltipTrigger asChild>
              <Link
                href={url}
                aria-label={title}
                aria-current={isActivePath(pathname, url) ? 'page' : undefined}
                className={cn(
                  'flex h-11 w-11 items-center justify-center rounded-xl transition-colors',
                  isActivePath(pathname, url) ? 'bg-[rgba(62,215,140,0.10)] text-primary' : 'text-muted-foreground/60 hover:bg-hover hover:text-foreground',
                )}
              >
                <Icon className="h-5 w-5" />
              </Link>
            </TooltipTrigger>
            <TooltipContent side="right">{title}</TooltipContent>
          </Tooltip>
        ))}
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" onClick={toggleChat} aria-label="AI chat" className="flex h-11 w-11 items-center justify-center rounded-xl bg-[rgba(62,215,140,0.10)] text-primary transition-colors hover:bg-[rgba(62,215,140,0.18)]">
              <Sparkles className="h-5 w-5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">AI chat (⌘K)</TooltipContent>
        </Tooltip>
      </nav>
      <div className="flex flex-col items-center gap-2 pb-3">
        <NotificationBell direction="right" />
        <UserMenu size={44} side="right" />
      </div>
    </aside>
  );
});

const BottomNav = observer(function BottomNav() {
  const pathname = usePathname();
  const { open, setOpen, color } = useAccountSwitcher();
  const keyboardOpen = useOnScreenKeyboard();
  if (keyboardOpen) return null;
  const item = 'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl py-2 text-[10px] font-medium tracking-tight';
  return (
    <nav className="mobile-nav md:hidden flex shrink-0 items-stretch bg-sidebar px-1 pt-1.5" aria-label="Main">
      {NAV.filter((n) => !n.desktopOnly).map(({ title, url, icon: Icon }) => (
        <Link
          key={url}
          href={url}
          aria-current={isActivePath(pathname, url) ? 'page' : undefined}
          className={cn(item, isActivePath(pathname, url) ? 'text-primary' : 'text-muted-foreground')}
        >
          <Icon className="h-5 w-5" />
          <span className="max-w-full truncate">{title}</span>
        </Link>
      ))}
      <NotificationBell direction="up" />
      {/* Phones have no logo in view, so the switcher is an item in this menu. */}
      <UserMenu size={24} side="top" className={cn(item, 'text-muted-foreground')} label="Account" onSwitchAccount={() => setOpen(true)} accountColor={color} />
      {open && <AccountPopover onClose={() => setOpen(false)} direction="up" />}
    </nav>
  );
});
