"use client";

import { useContext, useEffect, useState } from "react";
import { Loader2, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { AppContext } from "@/contexts/context";
import { generateAccountColor } from "@/utils/account-utils";
import { isAbortError, useAbortableFetch } from "@/hooks/useAbortableFetch";
import type { SelectedChannel } from "@/lib/kit/order-types";

interface ChannelOption {
  code: string;
  name: string;
  account_number: string | null;
  is_active: boolean;
  kind?: "webhook" | "account";
}

interface AccountOption {
  account_number: string;
  nickname: string | null;
  account_kind: "live" | "paper";
  horizon: "intraday" | "swing";
  code: string | null;
}

interface ChannelPickerProps {
  selectedCode?: string | null;
  onSelect: (channel: SelectedChannel) => void;
  variant?: "popover" | "inline";
  emptyHint?: string;
}

export function ChannelPicker({
  selectedCode,
  onSelect,
  variant = "popover",
  emptyHint = "No accounts yet. Create one on the Accounts page.",
}: ChannelPickerProps) {
  const context = useContext(AppContext);
  const [channels, setChannels] = useState<ChannelOption[] | null>(null);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [resolving, setResolving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { abortableFetch } = useAbortableFetch();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await abortableFetch("/api/channels");
        if (!res.ok) throw new Error(`${res.status}`);
        const json = (await res.json()) as {
          success: boolean;
          channels: ChannelOption[];
          accounts?: Array<Omit<AccountOption, "code">>;
        };
        if (cancelled) return;
        const all = json.channels || [];
        const active = all.filter(
          (c) => c.is_active && c.kind !== "account" && !c.name.startsWith("__test_"),
        );
        setChannels(active);
        setAccounts(
          (json.accounts || []).map((a) => ({
            ...a,
            code: all.find((c) => c.kind === "account" && c.account_number === a.account_number)?.code ?? null,
          })),
        );
      } catch (err: unknown) {
        if (cancelled || isAbortError(err)) return;
        setError(err instanceof Error ? err.message : "Failed to load");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [abortableFetch]);

  const isInline = variant === "inline";

  if (channels === null && !error) {
    return (
      <div
        className={cn(
          "flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground",
          isInline && "rounded-[18px] bg-elevated",
        )}
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading channels…
      </div>
    );
  }

  if (error) {
    return (
      <div
        className={cn(
          "px-3 py-2 text-xs text-muted-foreground",
          isInline && "rounded-[18px] bg-elevated",
        )}
      >
        Failed to load channels.
      </div>
    );
  }

  const pickAccount = async (a: AccountOption) => {
    if (a.code) {
      onSelect({ code: a.code, name: a.nickname ?? a.account_number, account_number: a.account_number });
      return;
    }
    setResolving(a.account_number);
    try {
      const res = await fetch("/api/channels/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ account_number: a.account_number }),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; channel?: { code: string; name: string }; error?: string };
      if (!res.ok || !json.channel) throw new Error(json.error || `HTTP ${res.status}`);
      const code = json.channel.code;
      setAccounts((prev) => prev.map((x) => (x.account_number === a.account_number ? { ...x, code } : x)));
      onSelect({ code, name: json.channel.name, account_number: a.account_number });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to resolve the account's channel");
    } finally {
      setResolving(null);
    }
  };

  if ((!channels || channels.length === 0) && accounts.length === 0) {
    return (
      <div
        className={cn(
          "px-3 py-2 text-xs text-muted-foreground",
          isInline && "rounded-[18px] bg-elevated",
        )}
      >
        {emptyHint}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col",
        isInline
          ? "rounded-[18px] bg-elevated p-2"
          : "py-1",
      )}
    >
      {isInline && (
        <div className="px-2 pb-2 pt-1 text-meta font-bold uppercase tracking-[0.12em] text-muted-foreground">
          Pick where to place orders
        </div>
      )}
      <div className="flex max-h-80 flex-col gap-0.5 overflow-y-auto">
        {accounts.length > 0 && (
          <div className="px-2.5 pb-0.5 pt-1 text-micro uppercase tracking-[0.1em] text-muted-foreground/80">
            Accounts
          </div>
        )}
        {accounts.map((a) => {
          const isSelected = !!a.code && selectedCode === a.code;
          const accountIdx = context.accountNumbers.indexOf(a.account_number);
          const accountColor = generateAccountColor(a.account_number, accountIdx >= 0 ? accountIdx : 0);
          const busy = resolving === a.account_number;
          return (
            <button
              key={`account:${a.account_number}`}
              type="button"
              disabled={busy}
              onClick={() => void pickAccount(a)}
              className={cn(
                "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm",
                "hover:bg-hover disabled:opacity-60",
                isSelected && "bg-hover",
              )}
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: accountColor }} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">
                <span className="font-semibold text-foreground">{a.nickname ?? a.account_number}</span>
                <span className="text-muted-foreground"> · </span>
                <span className="text-meta font-mono" style={{ color: accountColor }}>{a.account_number}</span>
                <span className="text-meta font-mono text-muted-foreground">
                  {" "}· {a.account_kind === "live" ? "LIVE" : "paper"}{a.horizon === "swing" ? " · swing" : ""}
                </span>
              </span>
              {busy ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : isSelected ? <Check className="h-4 w-4 shrink-0 text-primary" /> : null}
            </button>
          );
        })}
        {channels && channels.length > 0 && (
          <div className="px-2.5 pb-0.5 pt-2 text-micro uppercase tracking-[0.1em] text-muted-foreground/80">
            Channels
          </div>
        )}
        {(channels ?? []).map((c) => {
          const isSelected = selectedCode === c.code;
          const accountIdx = c.account_number
            ? context.accountNumbers.indexOf(c.account_number)
            : -1;
          const accountColor = c.account_number
            ? generateAccountColor(c.account_number, accountIdx >= 0 ? accountIdx : 0)
            : null;
          return (
            <button
              key={c.code}
              type="button"
              onClick={() =>
                onSelect({
                  code: c.code,
                  name: c.name,
                  account_number: c.account_number,
                })
              }
              className={cn(
                "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm",
                "hover:bg-hover",
                isSelected && "bg-hover",
              )}
            >
              {accountColor ? (
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: accountColor }}
                  aria-hidden="true"
                />
              ) : (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/40" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1 truncate">
                <span className="font-semibold text-foreground">{c.name}</span>
                <span className="text-muted-foreground"> · </span>
                <span
                  className="text-meta font-mono"
                  style={accountColor ? { color: accountColor } : undefined}
                >
                  {c.account_number || "no account"}
                </span>
                <span className="text-meta font-mono text-muted-foreground"> · {c.code}</span>
              </span>
              {isSelected && (
                <Check className="h-4 w-4 shrink-0 text-primary" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
