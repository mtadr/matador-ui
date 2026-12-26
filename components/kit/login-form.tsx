'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2, MailCheck } from 'lucide-react';
import { useSession } from '@/components/kit/use-session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { readOnboarding } from '@/lib/kit/onboarding';

async function post<T>(path: string, body: Record<string, string>): Promise<T> {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data as T;
}

const reason = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Try again.');

/** Asks for an email, then signs in through a one-time link. There is no password. */
export function LoginForm() {
  const router = useRouter();
  const token = useSearchParams().get('token');
  const session = useSession();
  const [sent, setSent] = useState<{ email: string; link: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const used = useRef<string | null>(null);

  useEffect(() => {
    if (session) router.replace(readOnboarding() ? '/dashboard' : '/onboarding');
  }, [session, router]);

  useEffect(() => {
    // A link works once, so an effect that runs twice must not use it twice.
    if (!token || used.current === token) return;
    used.current = token;
    post('/api/auth/verify', { token }).catch((err) => {
      setError(reason(err));
      setSent(null);
      router.replace('/login');
    });
  }, [token, router]);

  if (session || token) {
    return (
      <p role="status" className="flex items-center gap-3 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Signing you in…
      </p>
    );
  }
  if (sent) return <LinkSent {...sent} onBack={() => setSent(null)} />;
  return <EmailStep error={error} onError={setError} onSent={setSent} />;
}

function EmailStep(props: { error: string | null; onError: (message: string | null) => void; onSent: (sent: { email: string; link: string }) => void }) {
  const { error, onError, onSent } = props;
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onError(null);
    try {
      onSent(await post('/api/auth/magic-link', { email }));
    } catch (err) {
      onError(reason(err));
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} noValidate>
      <h1 className="text-3xl font-bold tracking-tight">Sign in</h1>
      <p className="mt-2 text-sm text-muted-foreground">Enter your email to get a sign-in link. No password needed.</p>
      <div className="mt-8 space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'email-error' : undefined}
          className="h-12"
        />
        {error && <p id="email-error" role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <Button type="submit" disabled={busy} className="mt-4 h-12 w-full">
        {busy ? <Loader2 className="animate-spin" /> : 'Email me a link'}
      </Button>
      <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
        This is a sample sign-in. Your email stays in this browser, and no email is sent.
      </p>
    </form>
  );
}

function LinkSent({ email, link, onBack }: { email: string; link: string; onBack: () => void }) {
  return (
    <div>
      <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-[rgba(62,215,140,0.10)] text-primary">
        <MailCheck className="h-6 w-6" />
      </div>
      <h1 className="text-3xl font-bold tracking-tight">Check your email</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        A real app would send a sign-in link to <strong className="break-words font-semibold text-foreground">{email}</strong>.
      </p>
      <div className="mt-8 rounded-2xl bg-card p-4">
        <p className="text-sm text-muted-foreground">This kit sends no email, so here is your link. It works once, for 15 minutes.</p>
        <Button asChild className="mt-4 h-12 w-full">
          <Link href={link} prefetch={false}>Open sign-in link</Link>
        </Button>
      </div>
      <Button type="button" variant="ghost" onClick={onBack} className="mt-4 w-full">
        <ArrowLeft /> Use a different email
      </Button>
    </div>
  );
}
