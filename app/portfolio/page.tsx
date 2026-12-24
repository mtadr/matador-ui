import { PaperHoldingsSection } from '@/components/paper-holdings-section';

export default function PortfolioPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <h1 className="text-2xl font-bold tracking-[-0.02em]">Portfolio</h1>
      <PaperHoldingsSection />
    </div>
  );
}
