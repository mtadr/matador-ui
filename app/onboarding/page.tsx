import type { Metadata } from 'next';
import { OnboardingFlow } from '@/components/kit/onboarding/onboarding-flow';
import { PicturePage } from '@/components/kit/picture-page';

export const metadata: Metadata = { title: 'Set up · Trading UI kit' };

export default function OnboardingPage() {
  return (
    <PicturePage headline={<>Your desk.<br />Your rules.</>} text="A few questions, then your sample accounts are ready.">
      <OnboardingFlow />
    </PicturePage>
  );
}
