import { TradingStrategiesSection } from '@/components/trading-strategies-section';

export default function StrategiesPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <h1 className="sr-only">Strategies</h1>
      <TradingStrategiesSection />
    </div>
  );
}
