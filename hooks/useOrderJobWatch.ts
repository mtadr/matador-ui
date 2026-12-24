"use client";

import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";

const JOB_POLL_MS = 2_000;
const JOB_WATCH_MS = 60_000;

export interface OrderJobWatchOptions {
  /** Runs on completion (the ticket refreshes its resting-orders list). */
  onCompleted?: (notificationId: number) => void;
}

/**
 * Follow a queued order's job to its end. Failure toasts the job's error
 * with an "Audit log" action and opens the audit trail on its own;
 * completion says so with the same action. A 404 means the process that
 * held the job is gone (restart, or a job swept) — nothing more to learn,
 * stop quietly. One watch at a time; a new placement replaces the previous.
 */
export function useOrderJobWatch({ onCompleted }: OrderJobWatchOptions) {
  const timer = useRef<number | null>(null);
  const completedRef = useRef(onCompleted);
  useEffect(() => {
    completedRef.current = onCompleted;
  }, [onCompleted]);

  useEffect(() => () => {
    if (timer.current != null) window.clearTimeout(timer.current);
  }, []);

  return useCallback((jobId: string, notificationId: number, label: string) => {
    if (timer.current != null) window.clearTimeout(timer.current);
    const startedAt = Date.now();
    const tick = async () => {
      timer.current = null;
      if (Date.now() - startedAt > JOB_WATCH_MS) return;
      try {
        const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, { credentials: "include" });
        if (res.status === 404) return;
        const job = (await res.json()) as { status?: string; error?: string | null };
        if (job.status === "failed") {
          toast.error(`${label} failed`, {
            description: job.error ?? "The order did not go through.",
            duration: 12_000,
          });
          return;
        }
        if (job.status === "completed") {
          toast.success(`${label} processed`);
          completedRef.current?.(notificationId);
          return;
        }
      } catch {
        // transient — poll again
      }
      timer.current = window.setTimeout(tick, JOB_POLL_MS);
    };
    timer.current = window.setTimeout(tick, JOB_POLL_MS);
  }, []);
}
