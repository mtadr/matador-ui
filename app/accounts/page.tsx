import { BrokerStatus } from '@/components/kit/onboarding/broker-status';
import { PaperAccountsSection } from '@/components/paper-accounts-section';

export default function AccountsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <h1 className="sr-only">Paper accounts</h1>
      <BrokerStatus />
      <PaperAccountsSection />
    </div>
  );
}
