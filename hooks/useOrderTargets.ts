"use client";

import { useCallback, useEffect, useState } from "react";
import { isAbortError, useAbortableFetch } from "@/hooks/useAbortableFetch";

/**
 * Where a /trade ticket places an order — shared by the single-leg ticket
 * (components/quote-order-ticket) and the spread combo ticket
 * (components/spread-order-ticket), so both list the same accounts and
 * channels and remember the same last pick.
 */

const CHANNEL_STORAGE_KEY = "uikit:quoteOrderChannel";

interface ChannelRow {
  code: string;
  name: string;
  kind?: "webhook" | "account";
  account_number: string | null;
  is_active: boolean;
  account_nickname: string | null;
  account_kind: "live" | "paper" | null;
  account_horizon: "intraday" | "swing" | null;
}

interface AccountRow {
  account_number: string;
  nickname: string | null;
  account_kind: "live" | "paper";
  horizon: "intraday" | "swing";
  is_default: boolean;
  channel_codes: string[];
}

export interface OrderTarget {
  key: string;
  label: string;
  accountNumber: string;
  nickname: string | null;
  kind: "live" | "paper";
  horizon: "intraday" | "swing";
  channelCode: string | null;
}

/** An account's target key: what a positions row (drawer or strip) or a deep link asks a ticket for. */
export const accountTargetKey = (accountNumber: string) => `account:${accountNumber}`;
/** The account a target key names: null for a channel, or for no key. */
export const targetAccount = (key: string | null): string | null =>
  key?.startsWith("account:") ? key.slice("account:".length) : null;

function buildTargets(accounts: AccountRow[], channels: ChannelRow[]): OrderTarget[] {
  const accountTargets: OrderTarget[] = accounts.map((a) => ({
    key: accountTargetKey(a.account_number),
    label: `${a.nickname ? `${a.nickname} · ` : ""}${a.account_number}${a.account_kind === "live" ? " · LIVE" : " · paper"}${a.horizon === "swing" ? " · swing" : ""}`,
    accountNumber: a.account_number,
    nickname: a.nickname,
    kind: a.account_kind,
    horizon: a.horizon,
    channelCode: null,
  }));
  const channelTargets: OrderTarget[] = channels
    .filter((c) => c.account_number && c.kind !== "account")
    .map((c) => ({
      key: `channel:${c.code}`,
      label: `${c.name} → ${c.account_nickname ?? c.account_number}${c.account_kind === "live" ? " · LIVE" : " · paper"}${c.account_horizon === "swing" ? " · swing" : ""}`,
      accountNumber: c.account_number as string,
      nickname: c.account_nickname,
      kind: c.account_kind === "live" ? "live" : "paper",
      horizon: c.account_horizon === "swing" ? "swing" : "intraday",
      channelCode: c.code,
    }));
  return [...accountTargets, ...channelTargets];
}

function readStoredTargetKey(): string | null {
  try {
    const raw = window.localStorage.getItem(CHANNEL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { key?: string; code?: string } | string;
    if (typeof parsed === "string") return `channel:${parsed}`;
    return parsed?.key ?? (parsed?.code ? `channel:${parsed.code}` : null);
  } catch {
    return null;
  }
}

export function targetBody(target: OrderTarget): { channel_code: string } | { account_number: string } {
  return target.channelCode ? { channel_code: target.channelCode } : { account_number: target.accountNumber };
}

export function useOrderTargets(
  preferredKey: string | null,
  onChange?: () => void,
  onPick?: (key: string) => void,
) {
  const [targets, setTargets] = useState<OrderTarget[]>([]);
  // Where the ticket goes with no pick and nothing asked for, read once.
  const [fallbackKey, setFallbackKey] = useState<string | null>(null);
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const [accountCodes, setAccountCodes] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const { abortableFetch } = useAbortableFetch();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await abortableFetch("/api/channels", { credentials: "include", key: "ticket-channels" });
        const json = await res.json().catch(() => ({}));
        if (cancelled || !res.ok || !Array.isArray(json.channels)) return;
        const channels = (json.channels as ChannelRow[]).filter((c) => c.is_active && c.account_number && !c.name.startsWith("__test_"));
        setAccountCodes(Object.fromEntries(
          channels.filter((c) => c.kind === "account").map((c) => [c.account_number as string, c.code]),
        ));
        const accounts = Array.isArray(json.accounts) ? (json.accounts as AccountRow[]) : [];
        const built = buildTargets(accounts, channels);
        setTargets(built);
        const stored = readStoredTargetKey();
        const defaultPaper = accounts.find((a) => a.account_kind === "paper" && a.is_default);
        setFallbackKey(
          built.find((t) => t.key === stored)?.key
          ?? (defaultPaper ? accountTargetKey(defaultPaper.account_number) : built[0]?.key ?? null),
        );
      } catch (err) {
        if (!isAbortError(err)) setLoadError("Couldn't load accounts");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [abortableFetch]);

  const selectTarget = useCallback((key: string) => {
    setPickedKey(key);
    onChange?.();
    onPick?.(key);
    try {
      window.localStorage.setItem(CHANNEL_STORAGE_KEY, JSON.stringify({ key }));
    } catch {
      // Per-viewer convenience only.
    }
  }, [onChange, onPick]);

  const pickChannel = useCallback((channel: { code: string; account_number: string | null }) => {
    const asChannel = `channel:${channel.code}`;
    if (targets.some((t) => t.key === asChannel)) return selectTarget(asChannel);
    if (!channel.account_number) return;
    setAccountCodes((prev) => ({ ...prev, [channel.account_number as string]: channel.code }));
    selectTarget(accountTargetKey(channel.account_number));
  }, [targets, selectTarget]);

  const targetKey = pickedKey ?? preferredKey ?? fallbackKey;
  const target = targets.find((t) => t.key === targetKey) ?? null;
  const pickerCode = target ? (target.channelCode ?? accountCodes[target.accountNumber] ?? null) : null;

  return { targets, target, pickerCode, pickChannel, loadError };
}
