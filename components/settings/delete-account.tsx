"use client"

import { useState } from "react"
import { Loader2, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useToast } from "@/hooks/use-toast"
import { confirmsDeletion } from "@/lib/account"

/**
 * Settings → Profile danger zone. Deleting asks for the account's email to be retyped
 * (checked again by the server) and can't be undone. Afterwards the page reloads at /,
 * signed out.
 */
// A full page load, not router.push: it drops the signed-in state already held in memory
// eslint-disable-next-line @next/next/no-location-assign-relative-destination
const reloadHome = () => window.location.assign("/")

export function DeleteAccount({ email, onDeleted = reloadHome }: {
  email: string
  onDeleted?: () => void
}) {
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState("")
  const [isDeleting, setIsDeleting] = useState(false)
  const confirmed = confirmsDeletion(email, typed)

  const handleDelete = async () => {
    setIsDeleting(true)
    try {
      const response = await fetch("/api/auth/profile", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: typed }),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || "Failed to delete account")
      }
      toast({ title: "Account deleted", description: "Your account and all your lists are gone." })
      onDeleted()
    } catch (error) {
      toast({
        title: "Couldn't delete your account",
        description: error instanceof Error ? error.message : "Please try again",
        variant: "destructive",
      })
      setIsDeleting(false)
    }
  }

  return (
    <section className="space-y-3 rounded-md border border-red-500/30 bg-red-500/5 p-4" aria-labelledby="danger-zone">
      <div>
        <h3 id="danger-zone" className="text-sm font-medium text-red-400">Delete account</h3>
        <p className="text-xs text-muted-foreground mt-1">
          Permanently delete your account and everything in it. This can&apos;t be undone.
        </p>
      </div>

      {!open ? (
        <Button
          variant="outline"
          size="sm"
          className="border-red-500/40 text-red-400 hover:bg-red-500/10 hover:text-red-300"
          onClick={() => setOpen(true)}
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete account…
        </Button>
      ) : (
        <div className="space-y-3">
          <div className="text-sm text-foreground/80">
            <p className="mb-1">This deletes, right away and for good:</p>
            <ul className="list-disc list-inside space-y-0.5 text-xs text-muted-foreground ml-1">
              <li>all your lists, with their groups and notes</li>
              <li>their public links (anyone who opens one gets “not found”)</li>
              <li>your API keys</li>
              <li>your profile and Google sign-in connection</li>
            </ul>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="delete-confirm" className="text-xs font-normal text-foreground/80">
              Type <span className="font-mono font-medium text-foreground select-all">{email}</span> to confirm
            </Label>
            <Input
              id="delete-confirm"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={email}
              disabled={isDeleting}
            />
          </div>
          <div className="flex gap-2">
            <Button
              variant="destructive"
              size="sm"
              disabled={!confirmed || isDeleting}
              onClick={handleDelete}
            >
              {isDeleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              {isDeleting ? "Deleting…" : "Delete my account"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={isDeleting}
              onClick={() => { setOpen(false); setTyped("") }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
