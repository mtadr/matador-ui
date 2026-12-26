"use client";

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import ActivityView from '@/app/activity/activity-view';

/** `/activity` opens the latest day; `/activity?date=2026-12-01` opens that one. */
function ActivityDay() {
  const date = useSearchParams().get('date') ?? undefined;
  return <ActivityView key={date} initialDate={date} />;
}

export default function ActivityPage() {
  return <Suspense fallback={null}><ActivityDay /></Suspense>;
}
