import { Activity, BarChart2, Bot, Coffee, Coins, LayoutGrid, Telescope, Wallet, Zap, type LucideIcon } from 'lucide-react';

/** The phone bar has room for five; the rest are in its Account menu. */
export const NAV: Array<{ title: string; url: string; icon: LucideIcon; desktopOnly?: true }> = [
  { title: 'Dashboard', url: '/dashboard', icon: BarChart2 },
  { title: 'Flow', url: '/flow', icon: Coffee },
  { title: 'Portfolio', url: '/portfolio', icon: Coins },
  { title: 'Trade', url: '/trade', icon: Zap },
  { title: 'Automation', url: '/automation', icon: Bot },
  { title: 'Activity', url: '/activity', icon: Activity, desktopOnly: true },
  { title: 'Research', url: '/research', icon: Telescope, desktopOnly: true },
  { title: 'Accounts', url: '/accounts', icon: Wallet, desktopOnly: true },
  { title: 'Components', url: '/components', icon: LayoutGrid, desktopOnly: true },
];

/** Opens the AI chat, or closes it. ⌘K and Ctrl+K do the same. */
export const toggleChat = (): void => { window.dispatchEvent(new Event('uikit:toggle-chat')); };

export const isActivePath = (pathname: string | null, url: string): boolean => (pathname ?? '').startsWith(url);
