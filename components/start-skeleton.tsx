"use client"

import { usePathname } from "next/navigation"
import { DashboardSkeleton } from "@/components/dashboard-skeleton"
import { PageSkeleton } from "@/components/page-skeleton"

const STATUS = "Loading…"
const CHART_PAGES = ["/research", "/trade"]

export function StartSkeleton() {
  const pathname = usePathname() ?? "/"
  const onDashboard = pathname === "/" || pathname.startsWith("/dashboard")
  const chart = CHART_PAGES.some((page) => pathname.startsWith(page))
  return (
    <div className="flex min-h-screen w-full">
      <div className="hidden w-16 shrink-0 bg-sidebar md:block" aria-hidden="true" />
      <div className="min-w-0 flex-1 p-4">
        {onDashboard
          ? <DashboardSkeleton statusText={STATUS} showQuote={false} />
          : <PageSkeleton variant={chart ? "chart" : "list"} statusText={STATUS} showQuote={false} />}
      </div>
    </div>
  )
}
