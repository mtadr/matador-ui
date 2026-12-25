"use client"

import { Loader2, Volume2, VolumeX } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface ChannelAnnounceButtonProps {
  name: string
  announce: boolean
  busy: boolean
  onToggle: () => void
  className?: string
}

/**
 * Speaker on/off for one channel: loud channels are read aloud when a signal
 * lands, quiet ones still show in the feed and notify, but never speak.
 */
export function ChannelAnnounceButton({ name, announce, busy, onToggle, className }: ChannelAnnounceButtonProps) {
  const label = announce ? `Mute announcements for ${name}` : `Announce ${name} out loud`
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn("h-11 w-11 p-0", className)}
      onClick={onToggle}
      disabled={busy}
      aria-pressed={announce}
      aria-label={label}
      title={announce ? "Announced out loud — click to mute" : "Muted — shown but not spoken. Click to announce"}
    >
      {busy ? (
        <Loader2 className="animate-spin" />
      ) : announce ? (
        <Volume2 className="text-primary" />
      ) : (
        <VolumeX className="text-muted-foreground" />
      )}
    </Button>
  )
}
