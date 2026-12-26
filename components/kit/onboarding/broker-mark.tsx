import type { Broker } from '@/lib/kit/brokers';

/** A colored tile with a broker's initials. It is a stand-in, not the broker's logo. */
export function BrokerMark({ broker, size = 40 }: { broker: Broker; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-[22%] font-extrabold tracking-tight"
      style={{ width: size, height: size, background: broker.color, color: broker.ink, fontSize: size * 0.4 }}
    >
      {broker.mark}
    </span>
  );
}
