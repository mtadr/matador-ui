import type { PreviewSpread, PreviewSpreadLeg } from '@/lib/spreadPreview';
import type { VerticalName } from '@/lib/spreadMath';

/** The account or channel an order ticket trades in. */
export interface SelectedChannel {
  code: string;
  name: string;
  account_number: string | null;
}

/** One leg of a spread, by side, type and strike. */
export interface SuggestedLeg {
  side: 'long' | 'short';
  optionType: 'call' | 'put';
  strike: number;
}

/** What the account pickers need to name, filter and sort an account. */
export interface AccountActivity {
  account_number: string;
  nickname: string | null;
  account_kind: string;
  linked_at?: string;
  last_trade_at?: string | null;
  open_positions?: number;
}

/** The checked order a ticket gets back before it places it. */
export interface OrderPreviewWidgetData {
  preview_id: string;
  symbol: string;
  instrument: 'stock' | 'option';
  side: 'buy' | 'sell';
  quantity: number;
  entry: { price_strategy: string; limit_price: number };
  bracket: { take_profit_price?: number; stop_loss_price?: number };
  est_total_cost: number;
  structure?: VerticalName;
  legs?: PreviewSpreadLeg[];
  spread?: PreviewSpread;
}

/** Which trades a rule covers. */
export type WatchdogMode = 'paper' | 'live' | 'both';

/** Every account, or the picked ones. */
export type AccountScope = 'any' | 'all_members' | string[];
