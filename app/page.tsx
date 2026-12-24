'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** The kit opens on the dashboard. */
export default function Home() {
  const router = useRouter();
  useEffect(() => router.replace('/dashboard'), [router]);
  return null;
}
