"use client";

import { useEffect, useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
} from "@/components/ui/sheet";
import { Sparkles } from "lucide-react";
import { AIChatPanel } from "./AIChatPanel";

/**
 * The chat in a panel on the right. ⌘K or Ctrl+K opens it, and so does a
 * `uikit:toggle-chat` event on `window`, which the menus send.
 */
function keepOpenForToasts(event: Event) {
  const target = event.target as Element | null;
  if (target?.closest?.("[data-sonner-toaster]")) event.preventDefault();
}

export function AIChatSlideOver() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Skip when the user is typing in an input/textarea/contentEditable —
      // Cmd+K should still work, but only when the panel is closed. When
      // open, the panel's own composer focus handles input.
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
      if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    const onToggle = () => setOpen((prev) => !prev);
    window.addEventListener("uikit:toggle-chat", onToggle);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("uikit:toggle-chat", onToggle);
    };
  }, [open]);

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-[600px] p-0 flex flex-col bg-panel"
          onInteractOutside={keepOpenForToasts}
        >
          <div className="flex items-center gap-2.5 px-5 pb-2 pt-5">
            <Sparkles className="h-[17px] w-[17px] text-primary" strokeWidth={2} />
            <SheetTitle className="text-[17px] font-bold tracking-tight text-foreground">
              AI chat
            </SheetTitle>
          </div>
          <div className="flex-1 overflow-hidden">
            <AIChatPanel embedded />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
