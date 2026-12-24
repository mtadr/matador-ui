import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-lg px-2 py-0.5 text-xs font-semibold w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:ring-ring/50 focus-visible:ring-[3px] transition-[color,box-shadow] overflow-hidden",
  {
    variants: {
      variant: {
        default:
          "bg-[rgba(62,215,140,0.12)] text-primary [a&]:hover:bg-[rgba(62,215,140,0.2)]",
        secondary:
          "bg-chip text-muted-foreground [a&]:hover:bg-hover",
        destructive:
          "bg-[rgba(251,113,133,0.12)] text-destructive [a&]:hover:bg-[rgba(251,113,133,0.2)]",
        outline:
          "bg-white/5 text-foreground [a&]:hover:bg-hover",
        purple: "bg-[rgba(192,132,252,0.12)] text-accent-purple",
        blue: "bg-[rgba(96,165,250,0.12)] text-accent-blue",
        amber: "bg-[rgba(234,179,8,0.12)] text-accent-amber",
        cyan: "bg-[rgba(34,211,238,0.12)] text-accent-cyan",
        solid: "bg-primary text-primary-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "span"

  return (
    <Comp
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
