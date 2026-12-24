"use client";

import { useCallback, useState } from "react";
import type { OrderPreviewWidgetData } from "@/lib/kit/order-types";
import { spreadTicketPlaceBody, spreadTicketPreviewBody } from "@/lib/spreadTicket";

type PreviewInput = Parameters<typeof spreadTicketPreviewBody>[0];

export type SpreadSubmitResult = { kind: "placed"; notificationId: number | null; jobId: string | null };

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; status: number; json: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, json };
}

export function useSpreadTicketSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = useCallback(async (input: PreviewInput & { limit: number }): Promise<SpreadSubmitResult | null> => {
    setBusy(true);
    setError(null);
    try {
      const preview = await postJson("/api/ai/orders/preview", spreadTicketPreviewBody(input));
      if (!preview.ok || preview.json.success === false) {
        throw new Error(String(preview.json.error || `Preview failed (${preview.status})`));
      }
      const p = preview.json.preview as OrderPreviewWidgetData;
      const placed = await postJson("/api/ai/orders/place", spreadTicketPlaceBody(p.preview_id, input.quantity, input.limit));
      if (!placed.ok || placed.json.ok === false) {
        throw new Error(String(placed.json.error || `Order failed (${placed.status})`));
      }
      return {
        kind: "placed",
        notificationId: typeof placed.json.notification_id === "number" ? placed.json.notification_id : null,
        jobId: typeof placed.json.job_id === "string" ? placed.json.job_id : null,
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  return { submit, busy, error, clearError: useCallback(() => setError(null), []) };
}
