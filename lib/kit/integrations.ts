/** Settings → Integrations: where a real server would send a message for each order. The kit only remembers the address. */
import { BookError, type Book } from '@/lib/kit/book';

const TYPES = ['discord', 'slack', 'webhook'] as const;

export interface SampleIntegration {
  type: (typeof TYPES)[number];
  webhook_url: string;
  is_active: boolean;
  updated_at: string;
}

function typeFrom(raw: unknown): SampleIntegration['type'] {
  const type = TYPES.find((t) => t === raw);
  if (!type) throw new BookError('Pick Discord, Slack or a custom webhook');
  return type;
}

export function saveIntegration(book: Book, body: Record<string, unknown>): SampleIntegration {
  const type = typeFrom(body.type);
  const address = String(body.webhook_url ?? '').trim();
  if (!URL.canParse(address) || new URL(address).protocol !== 'https:') throw new BookError('Enter a full address that starts with https');
  const row = { type, webhook_url: address, is_active: true, updated_at: new Date().toISOString() };
  book.integrations = [...book.integrations.filter((i) => i.type !== type), row];
  return row;
}

export function removeIntegration(book: Book, raw: string | null) {
  const type = typeFrom(raw);
  book.integrations = book.integrations.filter((i) => i.type !== type);
  return { success: true };
}
