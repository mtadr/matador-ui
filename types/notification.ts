export interface Notification {
    id: number
    ticker: string
    action: "buy" | "sell"
    price: number
    volume: number
    qty: number
    strategy: string
    market_position: string
    timenow: string
    interval: number
    comment: string
    channel: string,
    member_id: number,
    liveorder: boolean,
    skip: boolean,
    created_at: string
    event?: "entry" | "exit"
    strategy_name?: string
    channel_name?: string
}

export type OptionContract = {
  type: "call" | "put"
  id: string
  option_type: string
  strike_price: number
  bid_price: number
  ask_price: number
  symbol: string
  expiration: string
  strike: number
}