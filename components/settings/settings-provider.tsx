"use client"

import { createContext, Suspense, useCallback, useContext, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { KeyRound, Loader2, Settings, User } from "lucide-react"
import { useAuth } from "@/hooks/use-auth"
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { ApiKeysSettings } from "@/components/settings/api-keys-settings"
import { ProfileSettings } from "@/components/settings/profile-settings"

export type SettingsTab = "profile" | "api-keys"

const TABS: { id: SettingsTab; label: string; icon: typeof User }[] = [
  { id: "profile", label: "Profile", icon: User },
  { id: "api-keys", label: "API keys", icon: KeyRound },
]

const isTab = (value: string | null): value is SettingsTab => TABS.some((t) => t.id === value)

const SettingsContext = createContext<((tab?: SettingsTab) => void) | null>(null)

/** Opens the settings dialog, e.g. `openSettings("api-keys")`. */
export function useOpenSettings() {
  const open = useContext(SettingsContext)
  if (!open) throw new Error("useOpenSettings must be used within SettingsProvider")
  return open
}

/**
 * Settings live in a dialog over the current page. Links elsewhere (docs, the old
 * /settings URL) open it with `?settings=profile` or `?settings=api-keys`.
 */
export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [tab, setTab] = useState<SettingsTab | null>(null)
  const openSettings = useCallback((next: SettingsTab = "profile") => setTab(next), [])

  return (
    <SettingsContext.Provider value={openSettings}>
      {children}
      <Suspense fallback={null}>
        <OpenFromUrl onOpen={openSettings} />
      </Suspense>
      <SettingsDialog tab={tab} onTabChange={setTab} />
    </SettingsContext.Provider>
  )
}

function OpenFromUrl({ onOpen }: { onOpen: (tab: SettingsTab) => void }) {
  // Re-runs on client-side navigation too, e.g. a <Link> to /?settings=api-keys
  const requested = useSearchParams().get("settings")

  useEffect(() => {
    if (!isTab(requested)) return
    onOpen(requested)
    // Drop the parameter so closing the dialog (or a reload) doesn't reopen it. The
    // native history API changes the URL without a navigation; router.replace() here
    // refetched the page and looped in dev.
    const url = new URL(window.location.href)
    url.searchParams.delete("settings")
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
  }, [requested, onOpen])

  return null
}

function SettingsDialog({ tab, onTabChange }: { tab: SettingsTab | null; onTabChange: (tab: SettingsTab | null) => void }) {
  const { user, isLoading } = useAuth()

  return (
    <Dialog open={tab !== null} onOpenChange={(open) => !open && onTabChange(null)}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-blue-600 flex items-center justify-center">
              <Settings className="h-4 w-4 text-white" />
            </div>
            Settings
          </DialogTitle>
          <DialogDescription className="sr-only">Your profile and API keys</DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : !user ? (
          <div className="space-y-4 py-2 text-center text-sm text-foreground/80">
            <p>Sign in to edit your profile and manage API keys.</p>
            <GoogleSignInButton className="w-full" />
          </div>
        ) : (
          <div className="space-y-5">
            <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
              {TABS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => onTabChange(id)}
                  className={`flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    tab === id ? "bg-card text-foreground shadow-sm" : "text-foreground/80 hover:text-foreground"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>
            {/* Both stay mounted while the dialog is open, so switching tabs doesn't refetch the keys */}
            <div role="tabpanel" hidden={tab !== "profile"}>
              <ProfileSettings />
            </div>
            <div role="tabpanel" hidden={tab !== "api-keys"}>
              <ApiKeysSettings />
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
