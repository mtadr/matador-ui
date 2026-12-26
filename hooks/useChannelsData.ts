import { useCallback, useEffect, useState } from 'react';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';

export interface ChannelRow {
  id: number;
  code: string;
  name: string;
  account_number: string | null;
  is_active: boolean;
  kind?: 'webhook' | 'account';
  /** A matched LIVE strategy may trade through this channel. */
  allow_live: boolean;
  /** Signals are spoken out loud; false = shown and notified, never spoken. */
  announce: boolean;
  /** False: the channel has no URL, so nothing outside can post to it. */
  webhook_enabled?: boolean;
  webhook_secret: string | null;
  has_webhook_secret: boolean;
  webhook_secret_rotated_at: string | null;
  created_at: string;
}

/** The strategy fields the Channels tab needs to show what a channel feeds. */
export interface StrategyLite {
  id: number;
  name: string;
  active: boolean;
  mode: 'live' | 'paper';
  channel_match: string[] | null;
  account_number: string | null;
}

export interface AccountLite {
  account_number: string;
  nickname: string | null;
  account_kind: 'live' | 'paper';
}

export interface ChannelSaveInput {
  /** Present when editing; absent when creating. */
  code?: string;
  name: string;
  account_number: string;
  allow_live: boolean;
  webhook_enabled: boolean;
  strategy_ids: number[];
}

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

async function readJson(response: Response): Promise<Record<string, unknown>> {
  return response.json().catch(() => ({}));
}

/**
 * Channels, the strategies they feed and the member's accounts, plus the
 * channel mutations. A channel feeds only the strategies that name it, so the
 * tab needs both lists to say where a signal goes.
 */
export function useChannelsData() {
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [strategies, setStrategies] = useState<StrategyLite[]>([]);
  const [accounts, setAccounts] = useState<AccountLite[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { abortableFetch } = useAbortableFetch();

  const load = useCallback(async (): Promise<void> => {
    try {
      const [channelsRes, strategiesRes, accountsRes] = await Promise.all([
        abortableFetch('/api/channels'),
        abortableFetch('/api/strategies'),
        abortableFetch('/api/settings/account'),
      ]);
      const [channelsJson, strategiesJson, accountsJson] = await Promise.all([
        readJson(channelsRes),
        readJson(strategiesRes),
        readJson(accountsRes),
      ]);
      if (!channelsJson.success) {
        setError((channelsJson.error as string) || 'Failed to fetch channels');
        return;
      }
      setChannels(channelsJson.channels as ChannelRow[]);
      setStrategies(Array.isArray(strategiesJson.strategies) ? (strategiesJson.strategies as StrategyLite[]) : []);
      setAccounts(Array.isArray(accountsJson.accounts) ? (accountsJson.accounts as AccountLite[]) : []);
      setError(null);
    } catch (err) {
      if (isAbortError(err)) return;
      setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [abortableFetch]);

  useEffect(() => {
    // The hook mounts already loading; load() settles every state itself.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const reload = useCallback(async () => {
    setIsLoading(true);
    await load();
  }, [load]);

  const saveChannel = useCallback(async (input: ChannelSaveInput): Promise<Result<ChannelRow>> => {
    const { code, ...body } = input;
    try {
      const response = await fetch(code ? `/api/channels/${code}` : '/api/channels', {
        method: code ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await readJson(response);
      if (!data.success) return { ok: false, error: (data.error as string) || 'Failed to save channel' };
      await load();
      return { ok: true, value: data.channel as ChannelRow };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }, [load]);

  const toggleChannel = useCallback(async (channel: ChannelRow): Promise<Result<ChannelRow>> => {
    const flip = (active: boolean) =>
      setChannels((prev) => prev.map((c) => (c.id === channel.id ? { ...c, is_active: active } : c)));
    flip(!channel.is_active);
    try {
      const response = await fetch(`/api/channels/${channel.code}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toggle_active: true }),
      });
      const data = await readJson(response);
      if (!data.success) {
        flip(channel.is_active);
        return { ok: false, error: (data.error as string) || 'Failed to toggle channel' };
      }
      const updated = data.channel as ChannelRow;
      setChannels((prev) => prev.map((c) => (c.id === channel.id ? { ...c, ...updated } : c)));
      return { ok: true, value: updated };
    } catch (err) {
      flip(channel.is_active);
      return { ok: false, error: (err as Error).message };
    }
  }, []);

  const toggleAnnounce = useCallback(async (channel: ChannelRow): Promise<Result<ChannelRow>> => {
    const set = (announce: boolean) =>
      setChannels((prev) => prev.map((c) => (c.id === channel.id ? { ...c, announce } : c)));
    set(!channel.announce);
    try {
      const response = await fetch(`/api/channels/${channel.code}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ announce: !channel.announce }),
      });
      const data = await readJson(response);
      if (!data.success) {
        set(channel.announce);
        return { ok: false, error: (data.error as string) || 'Failed to update announcements' };
      }
      const updated = data.channel as ChannelRow;
      setChannels((prev) => prev.map((c) => (c.id === channel.id ? { ...c, ...updated } : c)));
      return { ok: true, value: updated };
    } catch (err) {
      set(channel.announce);
      return { ok: false, error: (err as Error).message };
    }
  }, []);

  const rotateSecret = useCallback(async (channel: ChannelRow): Promise<Result<ChannelRow>> => {
    try {
      const response = await fetch(`/api/channels/${channel.code}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rotate_secret: true }),
      });
      const data = await readJson(response);
      if (!data.success) return { ok: false, error: (data.error as string) || 'Failed to rotate webhook key' };
      const updated = data.channel as ChannelRow;
      setChannels((prev) => prev.map((c) => (c.id === channel.id ? { ...c, ...updated } : c)));
      return { ok: true, value: updated };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }, []);

  return { channels, strategies, accounts, isLoading, error, reload, saveChannel, toggleChannel, toggleAnnounce, rotateSecret };
}
