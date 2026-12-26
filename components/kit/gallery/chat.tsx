'use client';

import { useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { MessageList } from '@/components/ai-chat/MessageList';
import { OrderModifyModal } from '@/components/ai-chat/OrderModifyModal';
import { Specimen } from '@/components/kit/gallery/specimen';
import { toggleChat } from '@/components/kit/nav';
import { Button } from '@/components/ui/button';
import type { AIChatMessage, OrderPreviewWidgetData } from '@/contexts/AIChatContext';
import { sampleChat } from '@/lib/kit/chat-history';
import { sampleBook } from '@/lib/kit/install';

/** A finished conversation, with a chart, an options ladder and an order in it. */
export function Chat() {
  const messages = useMemo<AIChatMessage[]>(() => sampleChat(sampleBook()), []);
  const [order, setOrder] = useState<OrderPreviewWidgetData | null>(null);
  const [placed, setPlaced] = useState(false);
  return (
    <Specimen name="AI chat with its cards" file="components/ai-chat/MessageList.tsx" wide className="block space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">A sample conversation. Scroll it to see each card. The answers are scripted.</p>
        <Button type="button" variant="secondary" onClick={toggleChat}><Sparkles /> Open the chat</Button>
      </div>
      <div className="flex h-[720px] max-h-[80dvh] flex-col overflow-hidden rounded-2xl bg-background">
        <MessageList messages={messages} isStreaming={false} startAtTop onReviewAndPlace={placed ? undefined : setOrder} />
      </div>
      <OrderModifyModal open={order !== null} onOpenChange={(open) => { if (!open) setOrder(null); }} preview={order} onPreviewUpdate={setOrder} onPlaced={() => setPlaced(true)} />
    </Specimen>
  );
}
