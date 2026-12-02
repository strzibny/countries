'use server'

import { refresh } from 'next/cache'
import { isAdmin } from '@/lib/admin'
import { deleteUser, suspendUser, unsuspendUser, type AdminActionResult } from '@/lib/admin-data'
import { getCurrentUser } from '@/lib/session'

// Server Actions are reachable by a direct POST, so each one checks the admin itself.
async function asAdmin(action: (userId: string) => AdminActionResult, userId: unknown): Promise<AdminActionResult> {
  if (!isAdmin(await getCurrentUser())) return { ok: false, error: 'Not allowed' }
  if (typeof userId !== 'string') return { ok: false, error: 'User not found' }
  const result = action(userId)
  if (result.ok) refresh()
  return result
}

export async function suspendUserAction(userId: string) {
  return asAdmin(suspendUser, userId)
}

export async function unsuspendUserAction(userId: string) {
  return asAdmin(unsuspendUser, userId)
}

export async function deleteUserAction(userId: string) {
  return asAdmin(deleteUser, userId)
}
