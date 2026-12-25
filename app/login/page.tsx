import type { Metadata } from 'next';
import { Suspense } from 'react';
import Image from 'next/image';
import background from '@/components/kit/login-background.jpg';
import { LoginForm } from '@/components/kit/login-form';
import logo from '@/components/kit/logo.png';

export const metadata: Metadata = { title: 'Sign in · Trading UI kit' };

/** The picture with a line of text across two columns, the form in the third. On phones the picture sits behind the form. */
export default function LoginPage() {
  return (
    <div className="relative flex min-h-dvh w-full bg-background">
      <div className="absolute inset-0 overflow-hidden lg:relative lg:inset-auto lg:w-2/3">
        <Image src={background} alt="" fill priority unoptimized className="object-cover object-[24%_50%] lg:object-[72%_50%]" />
        <div className="absolute inset-0 bg-black/80 lg:bg-black/25" />
        <div className="absolute inset-0 hidden bg-gradient-to-t from-black via-black/50 via-35% to-transparent to-70% lg:block" />
        <div className="absolute left-8 top-8 hidden items-center gap-3 lg:flex">
          <Image src={logo} alt="" width={44} height={44} unoptimized />
          <span className="text-lg font-bold tracking-tight text-white">Trading UI kit</span>
        </div>
        <div className="absolute bottom-16 left-12 right-12 hidden max-w-md lg:block">
          <h2 className="text-4xl font-bold leading-tight tracking-tight text-white">Bulls. Bears.<br />One trading desk.</h2>
          <div className="my-6 h-1 w-12 bg-gradient-to-r from-purple-500 to-cyan-500" />
          <p className="text-sm font-medium text-white/70">Charts, options, strategies and your journal, all in one place.</p>
        </div>
      </div>
      <main className="relative flex flex-1 items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <Image src={logo} alt="" width={56} height={56} unoptimized className="mb-8 lg:hidden" />
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
