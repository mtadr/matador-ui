/**
 * Dashboard color palette - cyber/dark theme colors
 * These colors match the dashboard card accents and provide good contrast
 */
const ACCOUNT_COLOR_PALETTE = [
  'rgb(59, 130, 246)',   // Blue - matches primary accent
  'rgb(16, 185, 129)',   // Emerald/Green - success color
  'rgb(139, 92, 246)',   // Purple - secondary accent
  'rgb(236, 72, 153)',   // Pink - tertiary accent
  'rgb(251, 146, 60)',   // Orange - warning color
  'rgb(34, 211, 238)',   // Cyan - info color
  'rgb(248, 113, 113)',  // Red - danger color
  'rgb(250, 204, 21)',   // Yellow - attention color
];

/**
 * Generate a unique color for an account based on its index
 * Uses the dashboard color palette to ensure consistency
 * @param accountNumber - The account number string (unused, kept for compatibility)
 * @param index - The account index
 * @returns An RGB color string
 */
export function generateAccountColor(accountNumber: string, index: number = 0): string {
  // Cycle through the color palette based on index
  return ACCOUNT_COLOR_PALETTE[index % ACCOUNT_COLOR_PALETTE.length];
}

/**
 * Get initials from account number (last 4 digits)
 * @param accountNumber - The account number string
 * @returns Last 4 digits or formatted string
 */
export function getAccountInitials(accountNumber: string): string {
  return accountNumber.slice(-4);
}
