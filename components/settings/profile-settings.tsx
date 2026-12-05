"use client"

import { useState } from "react"
import { Loader2, Mail, User } from "lucide-react"
import { useAuth } from "@/hooks/use-auth"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { useToast } from "@/hooks/use-toast"
import { DeleteAccount } from "@/components/settings/delete-account"

export function ProfileSettings() {
  const { profile, refreshProfile } = useAuth()
  // Starts from the loaded profile; the dialog remounts this tab each time it opens
  const [fullName, setFullName] = useState(profile?.full_name ?? "")
  const [isSaving, setIsSaving] = useState(false)
  const { toast } = useToast()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSaving(true)
    try {
      const response = await fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: fullName }),
      })
      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || "Failed to update profile")
      }
      await refreshProfile()
      toast({ title: "Profile updated", description: "Your profile has been updated successfully." })
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to update profile",
        variant: "destructive",
      })
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="fullName">Full name</Label>
          <div className="relative">
            <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="fullName"
              type="text"
              placeholder="John Doe"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input id="email" type="email" value={profile?.email || ""} className="pl-10 bg-muted/50" disabled />
          </div>
          <p className="text-xs text-muted-foreground">Email cannot be changed.</p>
        </div>

        <Button type="submit" disabled={isSaving}>
          {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSaving ? "Saving..." : "Save changes"}
        </Button>
      </form>

      <Separator />

      <dl className="space-y-3 text-sm">
        <div>
          <dt className="font-medium text-foreground">Account ID</dt>
          <dd className="text-muted-foreground font-mono text-xs break-all">{profile?.id}</dd>
        </div>
        <div>
          <dt className="font-medium text-foreground">Member since</dt>
          <dd className="text-muted-foreground">
            {profile?.created_at
              ? new Date(profile.created_at).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
              : "N/A"}
          </dd>
        </div>
      </dl>

      {profile?.email && <DeleteAccount email={profile.email} />}
    </div>
  )
}
