"use client"

import { useState, useTransition } from "react"
import { Ban, Loader2, RotateCcw, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useToast } from "@/hooks/use-toast"
import type { AdminActionResult } from "@/lib/admin-data"
import { deleteUserAction, suspendUserAction, unsuspendUserAction } from "./actions"

type Confirm = "suspend" | "delete" | null

const COPY = {
  suspend: {
    title: "Suspend this user?",
    body: "They're signed out everywhere, can't sign in again, their API keys stop working and their public lists are hidden. Nothing is deleted; you can unsuspend them later.",
    button: "Suspend",
  },
  delete: {
    title: "Delete this user?",
    body: "Their account, lists, countries and API keys are deleted for good. This can't be undone.",
    button: "Delete forever",
  },
}

export function UserActions({ user }: { user: { id: string; email: string; suspended: boolean } }) {
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [pending, startTransition] = useTransition()
  const { toast } = useToast()

  const run = (action: (id: string) => Promise<AdminActionResult>, done: string) =>
    startTransition(async () => {
      const result = await action(user.id)
      setConfirm(null)
      if (result.ok) toast({ title: done, description: user.email })
      else toast({ title: "Couldn't do that", description: result.error, variant: "destructive" })
    })

  return (
    <div className="flex justify-end gap-1">
      {user.suspended ? (
        <Button
          size="sm"
          variant="ghost"
          className="text-white/70 hover:bg-white/10 hover:text-white"
          disabled={pending}
          onClick={() => run(unsuspendUserAction, "User unsuspended")}
        >
          {pending && !confirm ? <Loader2 className="animate-spin" /> : <RotateCcw />}
          Unsuspend
        </Button>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          className="text-amber-300 hover:bg-amber-400/10 hover:text-amber-200"
          disabled={pending}
          onClick={() => setConfirm("suspend")}
        >
          <Ban />
          Suspend
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        className="text-red-400 hover:bg-red-500/10 hover:text-red-300"
        disabled={pending}
        onClick={() => setConfirm("delete")}
      >
        <Trash2 />
        Delete
      </Button>

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && !pending && setConfirm(null)}>
        {confirm && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{COPY[confirm].title}</DialogTitle>
              <DialogDescription>
                <span className="font-medium text-foreground">{user.email}</span>
                <br />
                {COPY[confirm].body}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" disabled={pending} onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={pending}
                onClick={() =>
                  confirm === "delete"
                    ? run(deleteUserAction, "User deleted")
                    : run(suspendUserAction, "User suspended")
                }
              >
                {pending && <Loader2 className="animate-spin" />}
                {COPY[confirm].button}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}
