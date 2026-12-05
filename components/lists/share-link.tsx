"use client"

import { useEffect, useState } from "react"
import { Check, Copy, Share2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useToast } from "@/hooks/use-toast"

/** Absolute URL of a list's public page. */
export const publicListUrl = (listId: string) =>
  `${typeof window !== "undefined" ? window.location.origin : ""}/directory/${listId}`

/**
 * Copies text. The Clipboard API exists only on secure origins (https, localhost), so a
 * phone opening the dev server by LAN IP falls back to selecting a hidden textarea.
 */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the legacy path
  }
  const el = document.createElement("textarea")
  el.value = text
  el.setAttribute("readonly", "")
  el.style.position = "fixed"
  el.style.opacity = "0"
  document.body.appendChild(el)
  el.select()
  try {
    return document.execCommand("copy")
  } catch {
    return false
  } finally {
    el.remove()
  }
}

/**
 * The list's public link, written out in full, with Copy (and the system share sheet
 * where the browser has one, i.e. phones). Greyed out while the list is private.
 */
export function ShareLink({ listId, listName, isPublic }: { listId: string; listName: string; isPublic: boolean }) {
  const { toast } = useToast()
  const [url, setUrl] = useState(`/directory/${listId}`)
  const [copied, setCopied] = useState(false)
  const [canShare, setCanShare] = useState(false)

  // window is only known in the browser; set after mount so server and client markup match
  useEffect(() => {
    setUrl(publicListUrl(listId)) // eslint-disable-line react-hooks/set-state-in-effect
    setCanShare(typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches)
  }, [listId])

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(t)
  }, [copied])

  const handleCopy = async () => {
    if (await copyText(url)) {
      setCopied(true)
      toast({ title: "Link copied" })
    } else {
      toast({ title: "Couldn't copy", description: "Select the link and copy it manually", variant: "destructive" })
    }
  }

  const handleShare = async () => {
    try {
      await navigator.share({ title: listName, url })
    } catch {
      // user dismissed the share sheet
    }
  }

  return (
    <div className={`rounded-md border border-border bg-muted/50 p-3 ${isPublic ? "" : "opacity-60"}`}>
      <p className="text-xs text-muted-foreground mb-1.5">
        {isPublic ? "Public link" : "Turn on Public so others can open this link"}
      </p>
      <p
        className="font-mono text-xs text-foreground bg-card border border-border rounded px-2 py-1.5 break-all select-all"
        aria-label="Public link"
      >
        {url}
      </p>
      <div className="flex gap-2 mt-2">
        <Button variant="outline" size="sm" className="flex-1" disabled={!isPublic} onClick={handleCopy}>
          {copied ? <Check className="h-3.5 w-3.5 mr-1.5 text-green-400" /> : <Copy className="h-3.5 w-3.5 mr-1.5" />}
          {copied ? "Copied" : "Copy link"}
        </Button>
        {canShare && (
          <Button variant="outline" size="sm" className="flex-1" disabled={!isPublic} onClick={handleShare}>
            <Share2 className="h-3.5 w-3.5 mr-1.5" />
            Share…
          </Button>
        )}
      </div>
    </div>
  )
}
