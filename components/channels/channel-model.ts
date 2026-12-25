import type { ChannelRow, StrategyLite } from '@/hooks/useChannelsData';
import type { ModeChipMode } from '@/components/strategies/section-ui';

/** The full alert URL: code as the route, secret as ?key= when the channel has one. */
export function webhookUrlFor(channel: Pick<ChannelRow, 'code' | 'webhook_secret'>): string {
  const base = `${window.location.origin}/api/notifications/channel/${channel.code}`;
  return channel.webhook_secret ? `${base}?key=${encodeURIComponent(channel.webhook_secret)}` : base;
}

export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Fallback for browsers without clipboard permission.
    const input = document.createElement('input');
    input.value = text;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
  }
}

/** What a channel feeds: the strategies that name it, split by on/off. */
export interface ChannelFeed {
  on: StrategyLite[];
  off: StrategyLite[];
  /** Accounts the ON strategies land in (strategy override, else the channel's). */
  accounts: string[];
  /** Mode chips to show: what can actually trade through this URL. */
  modes: ModeChipMode[];
}

export function channelFeed(channel: ChannelRow, strategies: StrategyLite[]): ChannelFeed {
  const naming = strategies.filter((s) => (s.channel_match ?? []).includes(channel.code));
  const on = naming.filter((s) => s.active);
  const off = naming.filter((s) => !s.active);
  const accounts = Array.from(new Set(
    on.map((s) => s.account_number || channel.account_number).filter((a): a is string => !!a)
  ));
  const hasPaper = on.some((s) => s.mode !== 'live');
  const hasLive = on.some((s) => s.mode === 'live');
  const modes: ModeChipMode[] = [];
  if (hasLive && channel.allow_live) modes.push(hasPaper ? 'both' : 'live');
  else {
    if (hasPaper) modes.push('paper');
    if (hasLive) modes.push('live-blocked');
  }
  return { on, off, accounts, modes };
}

/** An active strategy whose only channel is this one cannot be unticked here. */
export function isPinnedToChannel(strategy: StrategyLite, code: string): boolean {
  const codes = strategy.channel_match ?? [];
  return strategy.active && codes.length === 1 && codes[0] === code;
}
