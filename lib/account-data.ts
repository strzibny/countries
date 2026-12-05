import { run } from '@/lib/db'

/**
 * Delete a user and everything of theirs. Only the profile row is deleted here; the
 * rest goes with it through ON DELETE CASCADE (db/migrations): sessions, Google sign-in
 * accounts, API keys, lists, and each list's countries.
 */
export function deleteAccount(userId: string) {
  run('DELETE FROM profiles WHERE id = ?', userId)
}
