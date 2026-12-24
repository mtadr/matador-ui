import { BarChart2, Bot, Coins, Wallet, Zap, type LucideIcon } from 'lucide-react';

export const NAV: Array<{ title: string; url: string; icon: LucideIcon }> = [
  { title: 'Dashboard', url: '/dashboard', icon: BarChart2 },
  { title: 'Portfolio', url: '/portfolio', icon: Coins },
  { title: 'Trade', url: '/trade', icon: Zap },
  { title: 'Strategies', url: '/strategies', icon: Bot },
  { title: 'Accounts', url: '/accounts', icon: Wallet },
];

export const isActivePath = (pathname: string | null, url: string): boolean => (pathname ?? '').startsWith(url);
