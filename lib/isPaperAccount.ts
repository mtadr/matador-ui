export function isPaperAccountNumber(accountNumber: string): boolean {
  return accountNumber.startsWith('PAPER-');
}
