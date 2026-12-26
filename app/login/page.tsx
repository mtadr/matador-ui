import type { Metadata } from 'next';
import { LoginForm } from '@/components/kit/login-form';
import { PicturePage } from '@/components/kit/picture-page';

export const metadata: Metadata = { title: 'Sign in · Trading UI kit' };

export default function LoginPage() {
  return (
    <PicturePage headline={<>Bulls. Bears.<br />One trading desk.</>} text="Charts, options, strategies and your journal, all in one place.">
      <LoginForm />
    </PicturePage>
  );
}
