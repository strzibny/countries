"use client"

import Link from "next/link"
import { Code, KeyRound, Settings } from "lucide-react"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"

/** Links shared by every page's account menu, placed above "Log out". */
export function AccountMenuItems() {
  return (
    <>
      <DropdownMenuItem asChild className="cursor-pointer">
        <Link href="/settings">
          <Settings className="mr-2 h-4 w-4" />
          Settings
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem asChild className="cursor-pointer">
        <Link href="/settings#api-keys">
          <KeyRound className="mr-2 h-4 w-4" />
          API keys
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem asChild className="cursor-pointer">
        <Link href="/docs/api">
          <Code className="mr-2 h-4 w-4" />
          API docs
        </Link>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
    </>
  )
}
