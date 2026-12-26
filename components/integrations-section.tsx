"use client"

import { useCallback, useEffect, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { isAbortError, useAbortableFetch } from "@/hooks/useAbortableFetch"

type IntegrationType = "slack" | "discord" | "webhook"

interface IntegrationRow {
  type: IntegrationType
  webhook_url: string
  is_active: boolean
  updated_at?: string
}

const META: Record<
  IntegrationType,
  { name: string; iconBg: string; iconColor: string; placeholder: string; help: string }
> = {
  discord: {
    name: "Discord",
    iconBg: "bg-[rgba(88,101,242,0.15)]",
    iconColor: "text-[#818cf8]",
    placeholder: "https://example.com/discord-webhook",
    help: "Server Settings → Integrations → Webhooks → Copy Webhook URL.",
  },
  slack: {
    name: "Slack",
    iconBg: "bg-[rgba(192,132,252,0.14)]",
    iconColor: "text-accent-purple",
    placeholder: "https://example.com/slack-webhook",
    help: "Slack App → Incoming Webhooks → Copy webhook URL.",
  },
  webhook: {
    name: "Custom Webhook",
    iconBg: "bg-[rgba(62,215,140,0.12)]",
    iconColor: "text-primary",
    placeholder: "https://example.com/your-endpoint",
    help: "With a real server, it gets a JSON POST for each order.",
  },
}

function DiscordIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515a.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0a12.64 12.64 0 0 0-.617-1.25a.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057a19.9 19.9 0 0 0 5.993 3.03a.078.078 0 0 0 .084-.028a14.09 14.09 0 0 0 1.226-1.994a.077.077 0 0 0-.041-.106a13.107 13.107 0 0 1-1.872-.892a.077.077 0 0 1-.008-.128a10.2 10.2 0 0 0 .372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127a12.299 12.299 0 0 1-1.873.892a.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028a19.839 19.839 0 0 0 6.002-3.03a.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.956-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.946-2.418 2.157-2.418c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  )
}

function SlackIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24">
      <path d="M5.042 15.165a2.528 2.528 0 0 0-2.52 2.523A2.528 2.528 0 0 0 5.042 20.21a2.528 2.528 0 0 0 2.52-2.522 2.528 2.528 0 0 0-2.52-2.523zm6.906 4.402c-.98-.12-1.726-.96-1.726-1.98 0-1.11.92-2.01 2.046-2.01.84 0 1.576.52 1.9 1.26l1.48-.56c-.52-1.24-1.72-2.1-3.18-2.1-1.84 0-3.34 1.46-3.34 3.26 0 1.78 1.44 3.22 3.22 3.22.84 0 1.6-.32 2.18-.84v-1.64h-1.58v-.6zm7.308-9.11H6.734c-.684 0-1.235.572-1.235 1.278v.653c0 .706.551 1.278 1.235 1.278h12.522c.684 0 1.235-.572 1.235-1.278v-.653c0-.706-.551-1.278-1.235-1.278z" />
    </svg>
  )
}

function WebhookIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
      <path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 1 1 8 13.91" />
      <path d="m6 17 3.13-5.78c.53-.97.43-2.22-.26-3.07A4 4 0 1 1 15.81 6" />
      <path d="m12 6 3.13 5.73c.53.97 1.62 1.6 2.74 1.46A4 4 0 1 1 17 21.18" />
    </svg>
  )
}

const ICONS: Record<IntegrationType, (props: { className?: string }) => React.ReactElement> = {
  discord: DiscordIcon,
  slack: SlackIcon,
  webhook: WebhookIcon,
}

function maskUrl(url: string): string {
  if (!url) return ""
  if (url.length <= 32) return url
  return `${url.slice(0, 24)}…${url.slice(-6)}`
}

export function IntegrationsSection() {
  const [integrations, setIntegrations] = useState<Record<IntegrationType, IntegrationRow | null>>({
    slack: null,
    discord: null,
    webhook: null,
  })
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<IntegrationType | null>(null)
  const [editUrl, setEditUrl] = useState("")
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState<IntegrationType | null>(null)
  const [editError, setEditError] = useState<string | null>(null)
  const { abortableFetch } = useAbortableFetch()

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const res = await abortableFetch("/api/settings/integrations")
      if (!res.ok) throw new Error("Failed to load integrations")
      const data = await res.json()
      const next: Record<IntegrationType, IntegrationRow | null> = {
        slack: null,
        discord: null,
        webhook: null,
      }
      for (const row of data.integrations as IntegrationRow[]) {
        next[row.type] = row
      }
      setIntegrations(next)
    } catch (err) {
      if (isAbortError(err)) return
      toast.error((err as Error).message || "Failed to load integrations")
    } finally {
      setLoading(false)
    }
  }, [abortableFetch])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const openEditor = (type: IntegrationType) => {
    setEditing(type)
    setEditUrl(integrations[type]?.webhook_url ?? "")
    setEditError(null)
  }

  const closeEditor = () => {
    if (saving) return
    setEditing(null)
    setEditUrl("")
    setEditError(null)
  }

  const save = async () => {
    if (!editing) return
    const url = editUrl.trim()
    if (!url) {
      setEditError("Webhook URL is required")
      return
    }
    setSaving(true)
    setEditError(null)
    try {
      const res = await fetch("/api/settings/integrations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: editing, webhook_url: url }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.error || "Failed to save")
      }
      const saved = (await res.json()) as IntegrationRow
      setIntegrations((prev) => ({ ...prev, [editing]: saved }))
      toast.success(`${META[editing].name} connected`)
      setEditing(null)
      setEditUrl("")
    } catch (err) {
      setEditError((err as Error).message || "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  const disconnect = async (type: IntegrationType) => {
    setRemoving(type)
    try {
      const res = await fetch(`/api/settings/integrations?type=${type}`, { method: "DELETE" })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.error || "Failed to remove")
      }
      setIntegrations((prev) => ({ ...prev, [type]: null }))
      toast.success(`${META[type].name} disconnected`)
    } catch (err) {
      toast.error((err as Error).message || "Failed to remove")
    } finally {
      setRemoving(null)
    }
  }

  const renderCard = (type: IntegrationType) => {
    const meta = META[type]
    const Icon = ICONS[type]
    const row = integrations[type]
    const connected = !!(row && row.is_active && row.webhook_url)

    return (
      <div key={type} className="flex items-center justify-between p-4 rounded-2xl bg-elevated">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 ${meta.iconBg} rounded-xl flex items-center justify-center shrink-0`}>
            <Icon className={`w-5 h-5 ${meta.iconColor}`} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold">{meta.name}</p>
            <p className="text-xs text-muted-foreground truncate">
              {connected ? (
                <>
                  Connected <span aria-hidden="true">•</span>{" "}
                  <span className="font-mono">{maskUrl(row!.webhook_url)}</span>
                </>
              ) : (
                "Not connected"
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {connected && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => disconnect(type)}
              disabled={removing === type}
            >
              {removing === type ? <Loader2 className="w-4 h-4 animate-spin" /> : "Disconnect"}
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => openEditor(type)}>
            {connected ? "Configure" : "Connect"}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="grid gap-y-6 max-w-2xl">
      <Card>
        <CardContent className="p-6">
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-medium tracking-tight">Order Notifications</h2>
              <p className="text-sm text-muted-foreground">
                Send order-execution notifications to your own Slack, Discord, or custom webhook.
                This kit saves the address but sends nothing.
              </p>
            </div>
            {loading ? (
              <div className="py-8 flex items-center justify-center text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading…
              </div>
            ) : (
              <div className="space-y-3">
                {(["discord", "slack", "webhook"] as IntegrationType[]).map(renderCard)}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Sheet open={!!editing} onOpenChange={(open) => !open && closeEditor()}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{editing ? `Configure ${META[editing].name}` : "Configure"}</SheetTitle>
            <SheetDescription>
              {editing ? META[editing].help : ""}
            </SheetDescription>
          </SheetHeader>
          <div className="px-4 py-2 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="webhook-url">Webhook URL</Label>
              <Input
                id="webhook-url"
                type="url"
                value={editUrl}
                onChange={(e) => setEditUrl(e.target.value)}
                placeholder={editing ? META[editing].placeholder : ""}
                disabled={saving}
                autoFocus
                className="font-mono text-[13px] bg-hover"
              />
              {editError && <p className="text-xs text-destructive">{editError}</p>}
            </div>
            {editing === "webhook" && (
              <div className="space-y-1.5">
                <Label>Example payload</Label>
                <p className="text-xs text-muted-foreground">
                  With a real server, each order would POST JSON like this:
                </p>
                <pre className="text-meta font-mono leading-relaxed text-muted-foreground bg-background/65 rounded-xl p-3 overflow-x-auto">
{`{
  "message": "Bought 10 SPY @ 450.25",
  "ticker": "SPY",
  "action": "buy",
  "price": 450.25,
  "volume": 10,
  "market_position": "long",
  "timenow": "2026-04-30T14:32:11Z"
}`}
                </pre>
              </div>
            )}
          </div>
          <SheetFooter>
            <Button variant="outline" onClick={closeEditor} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Save
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}

export default IntegrationsSection
