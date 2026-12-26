import { generateAccountColor } from '@/utils/account-utils';

export const signed = (n: number, text: string) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${text}`;
export const dollars = (n: number) => signed(n, `$${Math.abs(n).toLocaleString('en-US')}`);
export const tone = (n: number) => (n > 0 ? 'text-primary' : n < 0 ? 'text-destructive' : 'text-card-sub');

const accountOrder = ['PAPER-DEMO-01', 'PAPER-DEMO-02', 'PAPER-DEMO-03', 'LIVE-DEMO-01'];
export const colorOf = (account: string) => generateAccountColor(account, Math.max(0, accountOrder.indexOf(account)));
