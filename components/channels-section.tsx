"use client"

import { useCallback, useContext, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AppContext } from '@/contexts/context';
import { generateAccountColor } from '@/utils/account-utils';
import { useChannelsData, type ChannelRow as Channel, type ChannelSaveInput } from '@/hooks/useChannelsData';
import {
  AccountTag,
  countLabel,
  EmptyState,
  ErrorState,
  GroupLabel,
  LoadingRows,
  SectionHeader,
} from '@/components/strategies/section-ui';
import { ChannelRow } from '@/components/channels/channel-row';
import { ChannelAnnounceButton } from '@/components/channels/channel-announce-button';
import { ChannelSheet } from '@/components/channels/channel-sheet';
import { channelFeed, copyText, webhookUrlFor } from '@/components/channels/channel-model';

export function ChannelsSection() {
  const context = useContext(AppContext);
  const { channels, strategies, accounts, isLoading, error, reload, saveChannel, toggleChannel, toggleAnnounce, rotateSecret } = useChannelsData();

  const [sheet, setSheet] = useState<{ open: boolean; channel: Channel | null }>({ open: false, channel: null });
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [securingId, setSecuringId] = useState<number | null>(null);
  const [announcingId, setAnnouncingId] = useState<number | null>(null);
  const [highlightCode, setHighlightCode] = useState<string | null>(null);

  const accountColor = useCallback((account: string) => {
    const idx = context.accountNumbers.indexOf(account);
    return generateAccountColor(account, idx >= 0 ? idx : 0);
  }, [context.accountNumbers]);

  const flash = (code: string) => {
    setHighlightCode(code);
    setTimeout(() => setHighlightCode(null), 1500);
  };

  const handleCopy = async (channel: Channel) => {
    if (channel.has_webhook_secret && !channel.webhook_secret) {
      toast.error('This channel has a webhook key that could not be read — rotate the key, then copy the URL.');
      return;
    }
    await copyText(webhookUrlFor(channel));
    toast.success(channel.webhook_secret ? 'Webhook URL (with key) copied' : 'Webhook URL copied');
  };

  const handleToggle = async (channel: Channel) => {
    setTogglingId(channel.id);
    const result = await toggleChannel(channel);
    setTogglingId(null);
    if (result.ok) toast.success(`${channel.name} ${result.value.is_active ? 'on' : 'off'}`);
    else toast.error(result.error);
  };

  const handleAnnounce = async (channel: Channel) => {
    setAnnouncingId(channel.id);
    const result = await toggleAnnounce(channel);
    setAnnouncingId(null);
    if (result.ok) toast.success(`${channel.name} ${result.value.announce ? 'announced out loud' : 'muted — shown, not spoken'}`);
    else toast.error(result.error);
  };

  /** Install or rotate the key; the new URL goes straight to the clipboard. */
  const handleRotate = async (channel: Channel) => {
    setSecuringId(channel.id);
    const result = await rotateSecret(channel);
    setSecuringId(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    flash(channel.code);
    await copyText(webhookUrlFor(result.value));
    setSheet((prev) => (prev.channel?.id === channel.id ? { ...prev, channel: { ...prev.channel, ...result.value } } : prev));
    toast.success(
      channel.has_webhook_secret
        ? 'Key rotated — new URL copied.'
        : 'Webhook secured — new URL copied.'
    );
  };

  const handleSave = async (input: ChannelSaveInput): Promise<boolean> => {
    const result = await saveChannel(input);
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    flash(result.value.code);
    toast.success(input.code ? 'Channel saved' : input.webhook_enabled ? 'Channel created — copy its URL into your alert' : 'Channel created, with no webhook URL');
    return true;
  };

  const openSheet = (channel: Channel | null) => setSheet({ open: true, channel });

  if (isLoading) return <LoadingRows count={4} height="h-[76px]" />;
  if (error) return <ErrorState title="Failed to load channels" message={error} onRetry={reload} />;

  const webhooks = channels.filter((c) => c.kind !== 'account');
  const desk = channels.filter((c) => c.kind === 'account');
  const onCount = webhooks.filter((c) => c.is_active).length;
  const legacyCount = webhooks.filter((c) => !c.has_webhook_secret).length;

  return (
    <div className="w-full space-y-6">
      <SectionHeader
        title="Channels"
        count={countLabel(onCount, webhooks.length - onCount)}
        description="Where signals arrive. A channel feeds only the strategies listed on it."
        actions={
          <>
            <Button asChild variant="ghost" size="sm">
              <Link href="/docs#channels">
                <BookOpen />
                Docs
              </Link>
            </Button>
            <Button size="sm" onClick={() => openSheet(null)}>
              <Plus />
              New channel
            </Button>
          </>
        }
      />

      {legacyCount > 0 && (
        <div className="rounded-2xl bg-[rgba(234,179,8,0.10)] px-4 py-3 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">
            {legacyCount} channel{legacyCount === 1 ? '' : 's'} without a webhook key.
          </span>{' '}
          Anyone with the code can post. Secure it, then paste the new URL into the alert.
        </div>
      )}

      <section className="space-y-2" aria-label="Signal channels">
        <GroupLabel hint="Sample URLs. The kit has no server, so nothing can post to them">Signal channels</GroupLabel>
        {webhooks.length === 0 ? (
          <EmptyState
            title="No channels yet"
            body="A channel decides which strategies trade its signals. Give it a webhook URL if an outside alert posts to it."
            action={<Button size="sm" variant="secondary" onClick={() => openSheet(null)}><Plus />New channel</Button>}
          />
        ) : (
          <div role="list" className="space-y-1.5">
            {webhooks.map((channel) => (
              <div role="listitem" key={channel.id}>
                <ChannelRow
                  channel={channel}
                  feed={channelFeed(channel, strategies)}
                  accountColor={accountColor}
                  highlight={highlightCode === channel.code}
                  toggling={togglingId === channel.id}
                  securing={securingId === channel.id}
                  announcing={announcingId === channel.id}
                  onOpen={() => openSheet(channel)}
                  onToggle={() => handleToggle(channel)}
                  onAnnounce={() => handleAnnounce(channel)}
                  onCopy={() => handleCopy(channel)}
                  onSecure={() => handleRotate(channel)}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {desk.length > 0 && (
        <section className="space-y-2 pt-2" aria-label="Desk channels">
          <GroupLabel hint="Orders you place yourself · one per account · no URL">Desk channels</GroupLabel>
          <div role="list" className="grid grid-cols-2 gap-1.5 sm:grid-cols-[repeat(auto-fill,minmax(196px,1fr))]">
            {desk.map((c) => (
              <div role="listitem" key={c.id} className="space-y-1.5 rounded-[14px] bg-panel px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-[13.5px] font-semibold text-foreground">{c.name}</p>
                </div>
                {c.account_number && <AccountTag account={c.account_number} color={accountColor(c.account_number)} />}
              </div>
            ))}
          </div>
        </section>
      )}

      <ChannelSheet
        open={sheet.open}
        channel={sheet.channel}
        channels={channels}
        strategies={strategies}
        accounts={accounts.length > 0 ? accounts : context.accountNumbers.map((a) => ({ account_number: a, nickname: null, account_kind: a.startsWith('PAPER-') ? 'paper' : 'live' }))}
        accountColor={accountColor}
        onOpenChange={(open) => setSheet((prev) => ({ ...prev, open }))}
        onSave={handleSave}
        onRotate={handleRotate}
        onCopy={handleCopy}
      />
    </div>
  );
}
