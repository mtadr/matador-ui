import { PaperAccountsSection } from '@/components/paper-accounts-section';

export default function AccountsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <h1 className="text-2xl font-bold tracking-[-0.02em]">Paper accounts</h1>
      <PaperAccountsSection />
    </div>
  );
}
