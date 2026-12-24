import { useEffect, useState } from 'react';
import { isAbortError, useAbortableFetch } from '@/hooks/useAbortableFetch';

export interface ChannelOption {
  code: string;
  name: string;
  account_number: string | null;
  is_active: boolean;
  kind?: 'webhook' | 'account' | 'signal';
}

export interface AccountOption {
  account_number: string;
  nickname: string | null;
  is_sandbox: boolean;
  is_default: boolean;
  /** 'live' | 'paper' — the account picker groups and filters on it. */
  account_kind: string;
  /** Activity the picker sorts by: a new experiment, its last trade, open rows. */
  linked_at?: string;
  last_trade_at?: string | null;
  open_positions?: number;
}

interface StrategyTriggerOptions {
  channels: ChannelOption[];
  accounts: AccountOption[];
  isLoading: boolean;
  error: string | null;
  /** The accounts lookup alone failed — the override picker says so instead of "no accounts". */
  accountsError: boolean;
}

/**
 * Loads the lookup data the strategy editor's trigger/override controls need:
 * the member's channels (for the channel trigger) and accounts (for the account
 * override, with account_kind and recent activity so the picker can group
 * live vs paper and fold idle paper accounts away).
 *
 * Failures are non-fatal — the editor degrades to an empty channel list /
 * "Inherit from channel" rather than blocking the whole form on a lookup fetch.
 */
export function useStrategyTriggerOptions(): StrategyTriggerOptions {
  const [channels, setChannels] = useState<ChannelOption[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accountsError, setAccountsError] = useState(false);
  const { abortableFetch } = useAbortableFetch();

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setIsLoading(true);
      setError(null);
      setAccountsError(false);
      try {
        const [channelsRes, accountsRes] = await Promise.all([
          abortableFetch('/api/channels'),
          abortableFetch('/api/settings/account?activity=1'),
        ]);
        const channelsJson = await channelsRes.json().catch(() => ({}));
        const accountsJson = await accountsRes.json().catch(() => ({}));
        if (cancelled) return;

        if (Array.isArray(channelsJson?.channels)) {
          setChannels(channelsJson.channels);
        }
        if (Array.isArray(accountsJson?.accounts)) {
          setAccounts(accountsJson.accounts);
        }
        setAccountsError(!accountsRes.ok);
        if (!channelsRes.ok && !accountsRes.ok) {
          setError('Could not load channels or accounts');
        }
      } catch (err) {
        if (isAbortError(err)) return;
        if (!cancelled) {
          setError((err as Error).message);
          setAccountsError(true);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [abortableFetch]);

  return { channels, accounts, isLoading, error, accountsError };
}
