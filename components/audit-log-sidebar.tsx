"use client"

import React, { useState } from "react";
import { ChevronDown, ChevronUp, AlertCircle, Clipboard, Check } from "lucide-react";
import { JsonView } from "@/components/kit/json-view";
import type { AuditRow } from "@/lib/kit/signal-audit";

interface AuditLogSidebarProps {
  logs: AuditRow[];
}

export function AuditLogSidebar({ logs }: AuditLogSidebarProps) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Function to copy text to clipboard
  const copyToClipboard = (text: string, logId: number) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(logId);
      setTimeout(() => setCopiedId(null), 2000); // Reset copy icon after 2 seconds
    });
  };

  return (
    <div className="w-full flex flex-col gap-0.5 px-2 py-1">
      {logs.length === 0 && (
              <div className="p-4 text-muted-foreground text-sm" role="status">
                No audit logs found.
              </div>
            )}
            {logs.map((log) => {
              const isExpanded = expandedId === log.id;
              return (
              <div
                key={log.id}
                className={`rounded-xl cursor-pointer transition-colors ${
                  log.is_error
                    ? "bg-[rgba(244,88,122,0.07)]"
                    : isExpanded
                      ? "bg-panel"
                      : "hover:bg-hover"
                }`}
                onClick={() => setExpandedId(isExpanded ? null : log.id)}
              >
                <div className="flex items-center gap-2.5 px-3 py-2.5">
                  <span className="text-card-sub shrink-0 flex">
                    {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </span>
                  <span className={`font-mono text-xs font-medium truncate ${log.is_error ? "text-destructive" : ""}`}>
                    {log.event_name}
                  </span>
                    {log.is_error && (
                      <span title="Error" className="inline-flex shrink-0">
                        <AlertCircle className="h-3 w-3 text-destructive" />
                      </span>
                    )}
                  <span className="ml-auto shrink-0 font-mono text-meta text-card-sub">
                    {new Date(log.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/New_York" })}
                  </span>
                </div>
                {isExpanded && (
                  <div className="mx-2.5 mb-2.5 bg-[rgba(16,17,23,0.65)] rounded-[10px] p-3 max-h-96 cursor-auto overflow-auto relative group" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={(e) => {
                        e.stopPropagation(); // Prevent toggling expansion when clicking copy
                        copyToClipboard(
                          log.is_error && typeof log.data === "string"
                            ? log.data
                            : JSON.stringify(log.data, null, 2),
                          log.id
                        );
                      }}
                      className="absolute top-2 right-2 p-1 rounded-md hover:bg-hover text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Copy to clipboard"
                    >
                      {copiedId === log.id ? (
                        <Check className="h-4 w-4 text-primary" />
                      ) : (
                        <Clipboard className="h-4 w-4" />
                      )}
                    </button>
                    {log.is_error && typeof log.data === "string" ? (
                      <pre className="font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-all text-destructive pr-8">
                        {log.data}
                      </pre>
                    ) : (
                      <JsonView value={log.data} />
                    )}
                  </div>
                )}
              </div>
            );})}
    </div>
  );
}
