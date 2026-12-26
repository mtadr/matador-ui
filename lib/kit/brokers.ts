/**
 * The brokers on the onboarding page. Connecting one is pretend: the kit
 * contacts no broker and asks for no login. The names belong to their owners,
 * who have nothing to do with this kit.
 */
export interface Broker {
  id: string;
  name: string;
  /** The tile's background and letter colors. */
  color: string;
  ink: string;
  /** Stands in for the logo. Put the broker's own file here if you have the right to use it. */
  mark: string;
}

export const BROKERS: Broker[] = [
  { id: 'tasty', name: 'TastyTrade', color: '#d9203a', ink: '#ffffff', mark: 'tt' },
  { id: 'schwab', name: 'Charles Schwab', color: '#00a0df', ink: '#ffffff', mark: 'cs' },
  { id: 'robinhood', name: 'Robinhood', color: '#ccff00', ink: '#110e08', mark: 'R' },
  { id: 'public', name: 'Public', color: '#0038ff', ink: '#ffffff', mark: 'P' },
  { id: 'webull', name: 'Webull', color: '#0a5cff', ink: '#ffffff', mark: 'W' },
  { id: 'etrade', name: 'E*TRADE', color: '#6633cc', ink: '#ffffff', mark: 'E*' },
  { id: 'tradestation', name: 'TradeStation', color: '#1f3f77', ink: '#ffffff', mark: 'TS' },
];

export const brokerById = (id: string): Broker | undefined => BROKERS.find((b) => b.id === id);

export interface BrokerAccount { number: string; type: string }

/** The made-up accounts a broker "returns". */
export const brokerAccounts = (broker: Broker): BrokerAccount[] => [
  { number: `${broker.id.toUpperCase().slice(0, 6)}-DEMO-01`, type: 'Individual • Margin' },
  { number: `${broker.id.toUpperCase().slice(0, 6)}-DEMO-02`, type: 'Roth IRA • Cash' },
];
