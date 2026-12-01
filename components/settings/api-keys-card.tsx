"use client"

import { useCallback, useEffect, useState } from "react"
import { Check, Copy, KeyRound, Loader2, Trash2 } from "lucide-react"
import Link from "next/link"
import { authClient } from "@/lib/auth-client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useToast } from "@/hooks/use-toast"

interface ApiKeySummary {
  id: string
  name: string | null
  start: string | null
  createdAt: Date | string
  lastRequest: Date | string | null
  expiresAt: Date | string | null
}

const formatDate = (value: Date | string | null) =>
  value
    ? new Date(value).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })
    : null

export function ApiKeysCard() {
  const { toast } = useToast()
  const [keys, setKeys] = useState<ApiKeySummary[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [name, setName] = useState("")
  const [isCreating, setIsCreating] = useState(false)
  // The full key is only available right after creation
  const [newKey, setNewKey] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const loadKeys = useCallback(async () => {
    const { data, error } = await authClient.apiKey.list()
    if (error) {
      toast({ title: "Error", description: error.message || "Failed to load API keys", variant: "destructive" })
    }
    return data?.apiKeys ?? null
  }, [toast])

  const refreshKeys = useCallback(async () => {
    const apiKeys = await loadKeys()
    if (apiKeys) setKeys(apiKeys)
  }, [loadKeys])

  // The settings page renders after auth loads, so the browser can't jump to
  // /settings#api-keys on its own; scroll once the card exists
  useEffect(() => {
    if (window.location.hash === "#api-keys") {
      document.getElementById("api-keys")?.scrollIntoView({ behavior: "smooth" })
    }
  }, [])

  useEffect(() => {
    let active = true
    loadKeys().then((apiKeys) => {
      if (!active) return
      if (apiKeys) setKeys(apiKeys)
      setIsLoading(false)
    })
    return () => {
      active = false
    }
  }, [loadKeys])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    setIsCreating(true)
    const { data, error } = await authClient.apiKey.create({ name: name.trim() })
    setIsCreating(false)
    if (error || !data) {
      toast({ title: "Error", description: error?.message || "Failed to create API key", variant: "destructive" })
      return
    }
    setNewKey(data.key)
    setCopied(false)
    setName("")
    refreshKeys()
  }

  const handleCopy = async () => {
    if (!newKey) return
    try {
      await navigator.clipboard.writeText(newKey)
      setCopied(true)
    } catch {
      toast({ title: "Couldn't copy", description: "Select the key and copy it manually.", variant: "destructive" })
    }
  }

  const handleDelete = async (keyId: string) => {
    setDeletingId(keyId)
    const { error } = await authClient.apiKey.delete({ keyId })
    setDeletingId(null)
    setConfirmingId(null)
    if (error) {
      toast({ title: "Error", description: error.message || "Failed to revoke API key", variant: "destructive" })
      return
    }
    setKeys((current) => current.filter((k) => k.id !== keyId))
    toast({ title: "API key revoked" })
  }

  return (
    <Card id="api-keys" className="scroll-mt-8">
      <CardHeader>
        <CardTitle>API keys</CardTitle>
        <CardDescription>
          Use a key to manage your lists from scripts and other apps. Send it as the{" "}
          <code className="font-mono text-xs">x-api-key</code> header or as{" "}
          <code className="font-mono text-xs">Authorization: Bearer &lt;key&gt;</code>.{" "}
          <Link href="/docs/api" className="text-blue-600 hover:underline">
            Read the API docs
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <form onSubmit={handleCreate} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-2">
            <Label htmlFor="apiKeyName">New key name</Label>
            <Input
              id="apiKeyName"
              placeholder="e.g. Travel script"
              value={name}
              maxLength={32}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={isCreating || !name.trim()}>
            {isCreating ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            Create key
          </Button>
        </form>

        {newKey && (
          <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-4 dark:border-amber-700 dark:bg-amber-950/40">
            <p className="text-sm font-medium">Copy your new key now. You won&apos;t be able to see it again.</p>
            <div className="flex gap-2">
              <Input readOnly value={newKey} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
              <Button type="button" variant="outline" size="icon" onClick={handleCopy} aria-label="Copy API key">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setNewKey(null)}>
              Done
            </Button>
          </div>
        )}

        {isLoading ? (
          <div className="flex justify-center py-4">
            <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
          </div>
        ) : keys.length === 0 ? (
          <p className="text-sm text-gray-500">You don&apos;t have any API keys yet.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {keys.map((key) => (
              <li key={key.id} className="flex items-center justify-between gap-4 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{key.name || "Unnamed key"}</p>
                  <p className="text-xs text-gray-500">
                    <span className="font-mono">{key.start}…</span>
                    {" · "}Created {formatDate(key.createdAt)}
                    {" · "}
                    {key.lastRequest ? `Last used ${formatDate(key.lastRequest)}` : "Never used"}
                    {key.expiresAt && ` · Expires ${formatDate(key.expiresAt)}`}
                  </p>
                </div>
                {confirmingId === key.id ? (
                  <div className="flex shrink-0 gap-2">
                    <Button size="sm" variant="ghost" onClick={() => setConfirmingId(null)} disabled={deletingId === key.id}>
                      Cancel
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => handleDelete(key.id)} disabled={deletingId === key.id}>
                      {deletingId === key.id && <Loader2 className="h-4 w-4 animate-spin" />}
                      Revoke
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    onClick={() => setConfirmingId(key.id)}
                    aria-label={`Revoke ${key.name || "API key"}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
