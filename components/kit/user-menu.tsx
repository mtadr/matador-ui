'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { BadgeCheck, BookOpen, CreditCard, Gauge, Landmark, LogOut, Repeat, Settings, Sparkles, type LucideIcon } from 'lucide-react';
import profile from '@/components/kit/profile.png';
import { NAV, toggleChat } from '@/components/kit/nav';
import { useSession } from '@/components/kit/use-session';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

const LINKS: Array<{ title: string; url: string; icon: LucideIcon }> = [
  { title: 'Account', url: '/settings?tab=profile', icon: BadgeCheck },
  { title: 'Connect a broker', url: '/onboarding?step=broker', icon: Landmark },
  { title: 'Billing', url: '/settings?tab=billing', icon: CreditCard },
  { title: 'Settings', url: '/settings?tab=trading', icon: Settings },
  { title: 'Metrics', url: '/metrics', icon: Gauge },
  { title: 'Docs', url: '/docs', icon: BookOpen },
];

/** The sample member has no name of their own. */
export const MEMBER_NAME = 'Sample Trader';

interface UserMenuProps {
  /** The picture's size in pixels. */
  size: number;
  side: 'right' | 'top';
  className?: string;
  label?: string;
  /** Adds a "Switch account" item, for phones. */
  onSwitchAccount?: () => void;
  /** The dot that shows which account is in view, for phones. */
  accountColor?: string;
}

/** The menu behind the profile picture. */
export function UserMenu({ size, side, className, label, onSwitchAccount, accountColor }: UserMenuProps) {
  const router = useRouter();
  const session = useSession();
  const item = (title: string, Icon: LucideIcon, onSelect: () => void) => (
    <DropdownMenuItem key={title} onSelect={onSelect} className="rounded-lg max-md:py-2.5">
      <Icon className="mr-2 h-4 w-4" /> {title}
    </DropdownMenuItem>
  );
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" className={className} aria-label="Account menu">
          <span className="relative block">
            <Image src={profile} alt="" width={size} height={size} className={cn('rounded-[22%]', label && '-my-0.5')} unoptimized priority />
            {accountColor && <span className="absolute -bottom-0.5 -right-1 h-2 w-2 rounded-full" style={{ background: accountColor }} />}
          </span>
          {label && <span>{label}</span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="end" sideOffset={8} collisionPadding={8} className="z-[100] min-w-56">
        <DropdownMenuLabel className="flex items-center gap-2 px-1 py-1.5 font-normal">
          <Image src={profile} alt="" width={32} height={32} className="rounded-[22%]" unoptimized />
          <span className="grid min-w-0 flex-1 text-left text-sm leading-tight">
            <span className="truncate font-semibold">{MEMBER_NAME}</span>
            <span className="max-w-48 truncate text-xs">{session?.email}</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {onSwitchAccount && (
          <>
            {item('Switch account', Repeat, onSwitchAccount)}
            {item('AI chat', Sparkles, toggleChat)}
            {NAV.filter((n) => n.desktopOnly).map(({ title, url, icon }) => item(title, icon, () => router.push(url)))}
            <DropdownMenuSeparator />
          </>
        )}
        {item('Upgrade to Pro', Sparkles, () => router.push('/settings?tab=billing'))}
        <DropdownMenuSeparator />
        <DropdownMenuGroup>{LINKS.map(({ title, url, icon }) => item(title, icon, () => router.push(url)))}</DropdownMenuGroup>
        <DropdownMenuSeparator />
        {item('Log out', LogOut, () => void fetch('/api/auth/sign-out', { method: 'POST' }))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
