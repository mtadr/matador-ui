/** What someone picked during onboarding. It stays in this browser. */
export const EXPERIENCE = ['new', 'some', 'experienced'] as const;
export type Experience = (typeof EXPERIENCE)[number];

export interface Onboarding {
  experience: Experience;
  /** Null when they skipped the broker step. */
  brokerId: string | null;
  account: string | null;
}

/** Fired on `window` after the choices change in this tab. */
export const ONBOARDING_CHANGED = 'uikit:onboarding-changed';

const KEY = 'uikit.onboarding';

export function readOnboarding(): Onboarding | null {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Onboarding | null;
  } catch {
    return null;
  }
}

export function saveOnboarding(choices: Onboarding): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(choices));
  } catch {
    // Storage is blocked, so the choices are forgotten and onboarding shows again next time.
  }
  window.dispatchEvent(new Event(ONBOARDING_CHANGED));
}
