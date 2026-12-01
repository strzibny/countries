"use client"

import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { authClient } from '@/lib/auth-client'
import { Profile } from '@/types/database'

type SessionData = NonNullable<ReturnType<typeof authClient.useSession>['data']>

interface AuthContextType {
  user: SessionData['user'] | null
  profile: Profile | null
  session: SessionData['session'] | null
  isLoading: boolean
  signInWithGoogle: () => Promise<{ error: Error | null }>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

async function loadProfile(): Promise<Profile | null> {
  try {
    const response = await fetch('/api/auth/profile')
    if (response.ok) return (await response.json()).profile
  } catch (error) {
    console.error('Error fetching profile:', error)
  }
  return null
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const { data, isPending } = authClient.useSession()
  const user = data?.user ?? null
  const userId = user?.id ?? null

  // The profile is tagged with the user it belongs to, so a stale profile is
  // never shown after sign-out or a user switch.
  const [loaded, setLoaded] = useState<{ userId: string; profile: Profile | null } | null>(null)
  const profile = userId && loaded?.userId === userId ? loaded.profile : null
  const isProfileLoading = userId !== null && loaded?.userId !== userId

  // Load the profile whenever the signed-in user changes.
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    loadProfile().then((p) => {
      if (!cancelled) setLoaded({ userId, profile: p })
    })
    return () => {
      cancelled = true
    }
  }, [userId])

  const refreshProfile = useCallback(async () => {
    if (userId) setLoaded({ userId, profile: await loadProfile() })
  }, [userId])

  const signInWithGoogle = async () => {
    // Redirects to Google; on return Better Auth sets the session cookie and
    // sends the user to callbackURL.
    const { error } = await authClient.signIn.social({
      provider: 'google',
      callbackURL: '/',
      errorCallbackURL: '/login?error=Could not authenticate',
    })
    return { error: error ? new Error(error.message || 'Sign in failed') : null }
  }

  const signOut = async () => {
    const { error } = await authClient.signOut()
    if (error) {
      console.error('Error signing out:', error)
      throw new Error(error.message || 'Sign out failed')
    }
    if (!window.location.pathname.startsWith('/directory')) {
      router.push('/')
    }
    router.refresh()
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        session: data?.session ?? null,
        isLoading: isPending || isProfileLoading,
        signInWithGoogle,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
