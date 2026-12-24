"use client";

import { useContext, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChannelPicker } from "@/components/channel-picker";
import { AppContext } from "@/contexts/context";
import type { SelectedChannel } from "@/lib/kit/order-types";
import { generateAccountColor } from "@/utils/account-utils";
import { cn } from "@/lib/utils";

export function OrderTargetPicker({
  accountNumber,
  label,
  selectedCode,
  onSelect,
}: {
  /** Account the current target places into; colours the trigger dot. */
  accountNumber: string | null;
  label: string;
  selectedCode: string | null;
  onSelect: (channel: SelectedChannel) => void;
}) {
  const context = useContext(AppContext);
  const [open, setOpen] = useState(false);
  const idx = accountNumber ? (context?.accountNumbers ?? []).indexOf(accountNumber) : -1;
  const color = accountNumber ? generateAccountColor(accountNumber, idx >= 0 ? idx : 0) : null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Account or channel to trade in"
          className="flex h-9 w-full items-center gap-2 rounded-lg bg-background px-2.5 text-left text-sm hover:bg-hover"
        >
          <span
            className={cn("h-1.5 w-1.5 shrink-0 rounded-full", !color && "bg-muted-foreground/40")}
            style={color ? { backgroundColor: color } : undefined}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" sideOffset={6} className="w-80 p-2">
        <div className="px-2 pb-2 pt-1 text-meta font-bold uppercase tracking-[0.12em] text-muted-foreground">
          Trade in
        </div>
        <ChannelPicker
          selectedCode={selectedCode}
          onSelect={(channel) => {
            onSelect(channel);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
