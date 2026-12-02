"use client"

import Link from "next/link"
import { Code, KeyRound, Settings, Shield } from "lucide-react"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { useOpenSettings } from "@/components/settings/settings-provider"
import { useAuth } from "@/hooks/use-auth"
import { isAdmin } from "@/lib/admin"

/** Links shared by every page's account menu, placed above "Log out". */
export function AccountMenuItems() {
  const openSettings = useOpenSettings()
  const { user } = useAuth()
  return (
    <>
      <DropdownMenuItem className="cursor-pointer" onSelect={() => openSettings("profile")}>
        <Settings className="mr-2 h-4 w-4" />
        Settings
      </DropdownMenuItem>
      <DropdownMenuItem className="cursor-pointer" onSelect={() => openSettings("api-keys")}>
        <KeyRound className="mr-2 h-4 w-4" />
        API keys
      </DropdownMenuItem>
      <DropdownMenuItem asChild className="cursor-pointer">
        <Link href="/docs/api">
          <Code className="mr-2 h-4 w-4" />
          API docs
        </Link>
      </DropdownMenuItem>
      {isAdmin(user) && (
        <DropdownMenuItem asChild className="cursor-pointer">
          <Link href="/admin">
            <Shield className="mr-2 h-4 w-4" />
            Admin
          </Link>
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
    </>
  )
}
