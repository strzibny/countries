"use client"

import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { AboutDialog } from '@/components/about-dialog'
import { AccountMenuItems } from '@/components/account-menu-items'
import { Globe, Search, Info, MapPin, List, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/hooks/use-auth'

interface PublicList {
  id: string
  name: string
  description: string | null
  updated_at: string
  country_count: number
  owner_name: string
}

export default function PublicIndexPage() {
  const { user, profile, signOut } = useAuth()
  const [lists, setLists] = useState<PublicList[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [showAboutDialog, setShowAboutDialog] = useState(false)

  const getInitials = (name: string | null | undefined) => {
    if (!name) return 'U'
    return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
  }

  const fetchLists = useCallback(async (query: string) => {
    try {
      const params = query ? `?q=${encodeURIComponent(query)}` : ''
      const response = await fetch(`/api/lists/public${params}`)
      if (response.ok) {
        const data = await response.json()
        setLists(data.lists)
      }
    } catch (error) {
      console.error('Error fetching public lists:', error)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchLists('')
  }, [fetchLists])

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsLoading(true)
      fetchLists(searchQuery)
    }, 300)
    return () => clearTimeout(timer)
  }, [searchQuery, fetchLists])

  return (
    <div className="min-h-screen bg-gray-900">
      {/* Header */}
      <header>
        <div className="flex h-16 items-center justify-between px-6">
          <div className="pt-2">
            <Link href="/" className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-blue-600 flex items-center justify-center">
                <Globe className="h-4 w-4 text-white" />
              </div>
              <span className="text-xl font-semibold text-white">
                MyCountryList
              </span>
            </Link>
            <a
              href="https://x.com/strzibnyj"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-white/60 hover:text-white/80 transition-colors"
            >
              by Josef
            </a>
          </div>
          <div className="flex items-center gap-4">
            <Button
              variant="outline"
              className="bg-white/10 border-white/20 text-white hover:bg-white hover:text-gray-900"
              onClick={() => setShowAboutDialog(true)}
            >
              <Info className="h-4 w-4 mr-1" />
              About
            </Button>
            <Link href="/public">
              <Button variant="outline" className="bg-white/10 border-white/20 text-white hover:bg-white hover:text-gray-900">
                <List className="h-4 w-4 mr-1" />
                Public lists
              </Button>
            </Link>
            {user ? (
              <>
                <Link href="/lists">
                  <Button variant="outline" className="bg-white/10 border-white/20 text-white hover:bg-white hover:text-gray-900">
                    <Globe className="h-4 w-4 mr-1" />
                    My lists
                  </Button>
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" className="relative h-9 w-9 rounded-full">
                      <Avatar className="h-9 w-9">
                        <AvatarImage src={profile?.avatar_url || undefined} alt={profile?.full_name || 'User'} />
                        <AvatarFallback className="bg-white/20 text-white">
                          {getInitials(profile?.full_name)}
                        </AvatarFallback>
                      </Avatar>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-56" align="end" forceMount>
                    <DropdownMenuLabel className="font-normal">
                      <div className="flex flex-col space-y-1">
                        <p className="text-sm font-medium leading-none">{profile?.full_name || 'User'}</p>
                        <p className="text-xs leading-none text-gray-500">{profile?.email}</p>
                      </div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <AccountMenuItems />
                    <DropdownMenuItem
                      className="cursor-pointer text-red-600 focus:text-red-600"
                      onClick={() => signOut()}
                    >
                      <LogOut className="mr-2 h-4 w-4" />
                      Log out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <Link href="/">
                <Button variant="outline" className="bg-white/10 border-white/20 text-white hover:bg-white hover:text-gray-900">
                  Make your own
                </Button>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Content */}
      <div className="max-w-5xl mx-auto px-6 py-12">
        <div className="text-center mb-10">
          <h1 className="text-3xl font-bold text-white mb-3">Explore country lists</h1>
          <p className="text-white/60 max-w-lg mx-auto">
            Browse country lists shared by the community. Click any list to view it on the interactive globe.
          </p>
        </div>

        {/* Search */}
        <div className="relative max-w-md mx-auto mb-10">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-white/40" />
          <Input
            placeholder="Search lists..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 bg-white/10 border-white/20 text-white placeholder:text-white/40 focus-visible:ring-blue-500"
          />
        </div>

        {/* Results */}
        {isLoading ? (
          <div className="text-center py-16">
            <div className="text-white/60">Loading...</div>
          </div>
        ) : lists.length === 0 ? (
          <div className="text-center py-16">
            <MapPin className="h-12 w-12 text-white/20 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-white mb-2">
              {searchQuery ? 'No lists found' : 'No public lists yet'}
            </h3>
            <p className="text-white/60 mb-6">
              {searchQuery
                ? 'Try a different search term'
                : 'Be the first to share a country list with the community'}
            </p>
            {!searchQuery && (
              <Link href="/">
                <Button>Create a list</Button>
              </Link>
            )}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {lists.map((list) => (
              <Link
                key={list.id}
                href={`/public/${list.id}`}
                className="block rounded-lg border border-white/10 bg-white/5 p-5 hover:bg-white/10 transition-colors"
              >
                <h3 className="font-semibold text-white truncate">{list.name}</h3>
                {list.description && (
                  <p className="text-sm text-white/60 mt-1 line-clamp-2">{list.description}</p>
                )}
                <div className="flex items-center gap-3 mt-3 text-xs text-white/40">
                  <span>{list.country_count} {list.country_count === 1 ? 'country' : 'countries'}</span>
                  <span>by {list.owner_name}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      <AboutDialog open={showAboutDialog} onOpenChange={setShowAboutDialog} />
    </div>
  )
}
