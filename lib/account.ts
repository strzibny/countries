// Safe for client components (no database); the deletion itself is in lib/account-data.ts.

/**
 * Whether `typed` confirms deleting the account of `email`: the user retypes their
 * email address (case and surrounding spaces don't matter). Checked in the browser to
 * enable the button and again on the server, so the API can't skip it.
 */
export function confirmsDeletion(email: string, typed: unknown): boolean {
  return typeof typed === 'string' && typed.trim().toLowerCase() === email.trim().toLowerCase()
}
