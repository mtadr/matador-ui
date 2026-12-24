import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/** The design system's own text sizes, so they are not taken for colors. */
const twMerge = extendTailwindMerge({ extend: { theme: { text: ["meta", "micro"] } } })

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
