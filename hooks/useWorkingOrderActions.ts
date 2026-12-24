"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

export type WorkingOrderBusy = "cancel" | "market" | "modify";

interface ActionResponse {
  success?: boolean;
  error?: string;
  fill_price?: number;
}

/**
 * Cancel, fill-at-market and modify for resting paper orders — the
 * working-orders API behind the /trade ticket's and Portfolio's "Resting
 * orders" rows. Each action toasts its outcome and calls `onDone` (a list
 * refresh) whether it worked or not, since a 409 means the order moved on.
 */
export function useWorkingOrderActions(onDone: () => void) {
  const [busy, setBusy] = useState<Record<number, WorkingOrderBusy>>({});
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  const run = useCallback(
    async (
      accountNumber: string,
      orderId: number,
      kind: WorkingOrderBusy,
      init: RequestInit,
      success: (json: ActionResponse) => string,
    ): Promise<boolean> => {
      setBusy((prev) => ({ ...prev, [orderId]: kind }));
      try {
        const res = await fetch(`/api/paper-accounts/${accountNumber}/working-orders?id=${orderId}`, {
          credentials: "include",
          ...init,
        });
        const json = (await res.json().catch(() => ({}))) as ActionResponse;
        if (!res.ok || json.success === false) throw new Error(json.error || `HTTP ${res.status}`);
        toast.success(success(json));
        return true;
      } catch (err) {
        const verb = kind === "market" ? "fill" : kind;
        toast.error(`Couldn't ${verb} order #${orderId}: ${(err as Error).message}`);
        return false;
      } finally {
        setBusy((prev) => {
          const next = { ...prev };
          delete next[orderId];
          return next;
        });
        doneRef.current();
      }
    },
    [],
  );

  const cancel = useCallback(
    (accountNumber: string, orderId: number) =>
      run(accountNumber, orderId, "cancel", { method: "DELETE" }, () => `Order #${orderId} cancelled`),
    [run],
  );

  const fillAtMarket = useCallback(
    (accountNumber: string, orderId: number) =>
      run(
        accountNumber,
        orderId,
        "market",
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "fill_market" }) },
        (json) => `Order #${orderId} filled at market${json.fill_price != null ? ` @ $${Number(json.fill_price).toFixed(2)}` : ""}`,
      ),
    [run],
  );

  const modify = useCallback(
    (accountNumber: string, orderId: number, changes: { limit_price?: number; quantity?: number }) =>
      run(
        accountNumber,
        orderId,
        "modify",
        { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes) },
        () => `Order #${orderId} modified`,
      ),
    [run],
  );

  return { busy, cancel, fillAtMarket, modify };
}
