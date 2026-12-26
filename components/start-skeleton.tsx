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
    <div className="w-full p-4">
      {onDashboard
        ? <DashboardSkeleton statusText={STATUS} showQuote={false} />
        : <PageSkeleton variant={chart ? "chart" : "list"} statusText={STATUS} showQuote={false} />}
    </div>
  )
}
