"use client"

import { useState, useCallback, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { GlobeViewer } from '@/components/globe/globe-viewer'
import { GroupFilter } from '@/components/globe/group-filter'
import { CountryPanel } from '@/components/globe/country-panel'
import { SavePromptDialog } from '@/components/globe/save-prompt-dialog'
import { AuthDialog } from '@/components/auth/auth-dialog'
import { useUnsavedSelections } from '@/hooks/use-unsaved-selections'
import { useAuth } from '@/hooks/use-auth'
import { useToast } from '@/hooks/use-toast'
import { Globe, ChevronRight, X, LogOut, List, Plus, Trash2, ChevronLeft, Check, Pencil, Share2, MessageSquare, FileText, Search, Info } from 'lucide-react'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { CountryListWithCount, CountryListWithCountries, UnsavedCountrySelection, CountryGroup, DEFAULT_COLOR, GROUP_COLORS } from '@/types/database'
import { ALL_COUNTRIES } from '@/lib/countries'
import { countCountries, hasRegions, REGION_COUNTRIES, regionNoun, rowKey, rowKeyOf, selectionKey } from '@/lib/regions'
import {
  addSelection, ensureRegionParents, filterByGroup, globeColors, groupSection, hasSelection, removeGroupSelections, removeSelection,
  setSelectionGroup, targetName, updateSelection, type SelectionTarget,
} from '@/lib/selections'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

type PanelView = 'none' | 'selection' | 'lists' | 'list-detail'

export default function Home() {
  const {
    selections,
    groups,
    addGroup,
    updateGroup,
    removeGroup,
    addTarget,
    addCountry,
    removeCountry,
    updateNotes,
    updateCountryGroup,
    clearSelections,
    isHydrated,
  } = useUnsavedSelections()

  const { user, profile, signOut, isLoading: isAuthLoading } = useAuth()
  const { toast } = useToast()

  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [panelView, setPanelView] = useState<PanelView>('none')
  const [pendingSave, setPendingSave] = useState(false)
  const [showAuthDialog, setShowAuthDialog] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin')
  const [showAboutDialog, setShowAboutDialog] = useState(false)

  // Lists state
  const [lists, setLists] = useState<CountryListWithCount[]>([])
  const [selectedList, setSelectedList] = useState<CountryListWithCountries | null>(null)
  const [isLoadingLists, setIsLoadingLists] = useState(false)
  const [editingListId, setEditingListId] = useState<string | null>(null)
  const [editSelections, setEditSelections] = useState<UnsavedCountrySelection[]>([])
  const [editGroups, setEditGroups] = useState<CountryGroup[]>([])
  const [isSavingChanges, setIsSavingChanges] = useState(false)

  // Group selector popup state
  const [pendingCountry, setPendingCountry] = useState<SelectionTarget | null>(null)
  const [activeGroup, setActiveGroup] = useState<string | null>(null)
  // Country zoomed into on the globe to pick its regions (US states) for one group; null = world view
  const [focus, setFocus] = useState<{ country: string; group: string | null } | null>(null)
  const focusCountry = focus?.country ?? null

  // Fetch lists when user logs in
  useEffect(() => {
    if (user) {
      fetchLists()
    } else {
      setLists([])
      setSelectedList(null)
      setEditingListId(null)
    }
  }, [user])

  // Auto-open list from ?list= query param
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const listId = params.get('list')
    if (listId && user && !isAuthLoading) {
      fetchListDetail(listId)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isAuthLoading])

  const fetchLists = async () => {
    setIsLoadingLists(true)
    try {
      const response = await fetch('/api/lists')
      if (response.ok) {
        const data = await response.json()
        setLists(data.lists || [])
      }
    } catch (error) {
      console.error('Error fetching lists:', error)
    } finally {
      setIsLoadingLists(false)
    }
  }

  const fetchListDetail = async (listId: string) => {
    try {
      const response = await fetch(`/api/lists/${listId}`)
      if (response.ok) {
        const data = await response.json()
        setSelectedList(data.list)
        // Load groups from the list
        setEditGroups(data.list.groups || [])
        // Load countries into edit selections
        // (ensureRegionParents: states saved before they were picked per group get their country in their group)
        setEditSelections(ensureRegionParents(
          data.list.countries.map((c: { country_code: string; region_code: string | null; country_name: string; notes: string | null; color: string | null; group_id: string | null }) => ({
            country_code: c.country_code,
            region_code: c.region_code,
            country_name: c.country_name,
            notes: c.notes || '',
            color: c.color || DEFAULT_COLOR,
            group_id: c.group_id || null,
          }))
        ))
        setEditingListId(listId)
        setActiveGroup(null)
        setPanelView('list-detail')
      }
    } catch (error) {
      console.error('Error fetching list:', error)
    }
  }

  const handleDeleteList = async (listId: string) => {
    if (!confirm('Are you sure you want to delete this list?')) return

    try {
      const response = await fetch(`/api/lists/${listId}`, { method: 'DELETE' })
      if (response.ok) {
        setLists(lists.filter(l => l.id !== listId))
        if (editingListId === listId) {
          setEditingListId(null)
          setSelectedList(null)
          setEditSelections([])
          setPanelView('lists')
        }
        toast({ title: 'List deleted' })
      }
    } catch (error) {
      console.error('Error deleting list:', error)
      toast({ title: 'Error', description: 'Failed to delete list', variant: 'destructive' })
    }
  }

  const handleSaveListChanges = async () => {
    if (!selectedList || !editingListId) return

    setIsSavingChanges(true)
    try {
      // Diff against the saved rows by rowKey ('FR', 'US@<group>', 'US-TX@<group>'). For the
      // US and its states, a group change is a different row: it's removed and added.
      const saved = new Map(selectedList.countries.map(c => [rowKey(c), c]))
      const newKeys = new Set(editSelections.map(rowKey))

      const toAdd = editSelections.filter(s => !saved.has(rowKey(s)))
      const toRemove = selectedList.countries.filter(c => !newKeys.has(rowKey(c)))
      const toUpdate = editSelections.filter(s => {
        const existing = saved.get(rowKey(s))
        return existing && ((existing.notes || '') !== s.notes || existing.color !== s.color || (existing.group_id || null) !== s.group_id)
      })

      const operations: Promise<Response>[] = []
      const post = (country: UnsavedCountrySelection) => fetch(`/api/lists/${editingListId}/countries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(country),
      })

      // Removals first (deleting a country row also deletes its regions in that group),
      // then countries, then regions: the API wants a region's country in its group first
      await Promise.all(toRemove.map(country =>
        fetch(`/api/lists/${editingListId}/countries/${country.id}`, { method: 'DELETE' })))
      await Promise.all(toAdd.filter(c => !c.region_code).map(post))
      for (const country of toAdd.filter(c => c.region_code)) {
        operations.push(post(country))
      }

      for (const country of toUpdate) {
        const existing = saved.get(rowKey(country))
        if (existing) {
          operations.push(
            fetch(`/api/lists/${editingListId}/countries/${existing.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ notes: country.notes, color: country.color, group_id: country.group_id }),
            })
          )
        }
      }

      // Also save the groups
      operations.push(
        fetch(`/api/lists/${editingListId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ groups: editGroups }),
        })
      )

      await Promise.all(operations)
      toast({ title: 'Changes saved' })
      fetchLists()
      fetchListDetail(editingListId)
    } catch (error) {
      console.error('Error saving changes:', error)
      toast({ title: 'Error', description: 'Failed to save changes', variant: 'destructive' })
    } finally {
      setIsSavingChanges(false)
    }
  }

  // Check if we should auto-save after login
  useEffect(() => {
    if (!isAuthLoading && user && pendingSave && selections.length > 0) {
      setShowSaveDialog(true)
      setPendingSave(false)
    }
  }, [user, isAuthLoading, pendingSave, selections.length])

  // Check for pending save flag in sessionStorage
  useEffect(() => {
    if (isHydrated) {
      const hasPendingSave = sessionStorage.getItem('pending_save')
      if (hasPendingSave) {
        setPendingSave(true)
        sessionStorage.removeItem('pending_save')
      }
    }
  }, [isHydrated])

  const activeGroups = editingListId ? editGroups : groups
  const allSelections = editingListId ? editSelections : selections

  /** Add a country/region in the current mode (new selection or list being edited). */
  const addToActive = useCallback((target: SelectionTarget, groupId: string | null) => {
    if (editingListId) {
      const group = groupId ? editGroups.find(g => g.id === groupId) ?? null : null
      setEditSelections(prev => addSelection(prev, target, group))
    } else {
      addTarget(target, groupId)
    }
  }, [editingListId, editGroups, addTarget])

  const removeFromActive = useCallback((key: string) => {
    if (editingListId) setEditSelections(prev => removeSelection(prev, key))
    else removeCountry(key)
  }, [editingListId, removeCountry])

  /** Add right away, or ask for a group first when the list has groups. */
  const requestAdd = useCallback((target: SelectionTarget) => {
    if (activeGroups.length > 0) setPendingCountry(target)
    else addToActive(target, null)
  }, [activeGroups.length, addToActive])

  /** Zoom into a country to pick its regions for one group, adding the country to that group. */
  const enterFocus = useCallback((countryCode: string, countryName: string, groupId: string | null) => {
    if (!hasSelection(allSelections, rowKeyOf(countryCode, null, groupId))) addToActive({ countryCode, countryName }, groupId)
    setFocus({ country: countryCode, group: groupId })
  }, [allSelections, addToActive])

  const handleCountryClick = useCallback((countryCode: string, countryName: string) => {
    if (hasRegions(countryCode)) {
      // States are picked per group: use the group filter's group, else ask (no groups: none)
      if (activeGroups.length === 0) enterFocus(countryCode, countryName, null)
      else if (activeGroup) enterFocus(countryCode, countryName, activeGroup)
      else setPendingCountry({ countryCode, countryName, focusAfter: true })
    } else if (hasSelection(allSelections, countryCode)) {
      removeFromActive(countryCode)
    } else {
      requestAdd({ countryCode, countryName })
    }
    setPanelView(editingListId ? 'list-detail' : 'selection')
  }, [activeGroups.length, activeGroup, enterFocus, allSelections, requestAdd, removeFromActive, editingListId])

  const handleRegionClick = useCallback((regionCode: string, regionName: string, countryCode: string) => {
    if (!focus) return
    const key = rowKeyOf(countryCode, regionCode, focus.group)
    if (hasSelection(allSelections, key)) {
      removeFromActive(key)
    } else {
      const countryName = ALL_COUNTRIES.find(c => c.code === countryCode)?.name ?? countryCode
      addToActive({ countryCode, countryName, region: { code: regionCode, name: regionName } }, focus.group)
    }
    setPanelView(editingListId ? 'list-detail' : 'selection')
  }, [focus, allSelections, removeFromActive, addToActive, editingListId])

  // Escape leaves the zoomed-in country
  useEffect(() => {
    if (!focus) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !pendingCountry) setFocus(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focus, pendingCountry])

  const handleSelectGroup = (groupId: string | null) => {
    if (!pendingCountry) return
    if (pendingCountry.focusAfter) enterFocus(pendingCountry.countryCode, pendingCountry.countryName, groupId)
    else addToActive(pendingCountry, groupId)
    setPendingCountry(null)
  }

  const handleSaveClick = () => {
    if (!user) {
      sessionStorage.setItem('pending_save', 'true')
    }
    setShowSaveDialog(true)
  }

  const handleSaveList = async (name: string, description: string) => {
    try {
      const response = await fetch('/api/lists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          countries: selections,
          groups: groups,
        }),
      })

      if (!response.ok) throw new Error('Failed to create list')

      toast({
        title: 'List saved!',
        description: `"${name}" has been created with ${countCountries(selections)} countries`,
      })

      clearSelections()
      fetchLists()
      setPanelView('lists')
    } catch (error) {
      console.error('Error saving list:', error)
      toast({
        title: 'Error',
        description: 'Failed to save your list',
        variant: 'destructive',
      })
      throw error
    }
  }

  const handleNewList = () => {
    setFocus(null)
    setEditingListId(null)
    setSelectedList(null)
    setEditSelections([])
    setActiveGroup(null)
    clearSelections()
    setPanelView('none')
    toast({ title: 'Start selecting countries for your new list' })
  }

  const handleBackToLists = () => {
    setFocus(null)
    setEditingListId(null)
    setSelectedList(null)
    setEditSelections([])
    setActiveGroup(null)
    setPanelView('lists')
  }

  // Determine which countries to show on globe. While picking regions for a group, the
  // zoomed-in country shows only that group's rows (other groups' states are plain land).
  const filteredSelections = useMemo(() => {
    const filtered = activeGroup ? filterByGroup(allSelections, activeGroup) : allSelections
    if (!focus) return filtered
    const inFocusGroup = (s: UnsavedCountrySelection) => s.country_code === focus.country && (s.group_id ?? null) === focus.group
    return [...filtered.filter(s => s.country_code !== focus.country), ...allSelections.filter(inFocusGroup)]
  }, [allSelections, activeGroup, focus])

  const displayedCountries = useMemo(
    () => [...new Set(filteredSelections.map(selectionKey))],
    [filteredSelections]
  )

  // Build color map for globe (a country in several groups is drawn in a blend of their colors)
  const countryColors = useMemo(() => globeColors(filteredSelections), [filteredSelections])

  const focusRows = focus
    ? allSelections.filter(s => s.country_code === focus.country && (s.group_id ?? null) === focus.group)
    : []
  const focusRegionCount = focusRows.filter(s => s.region_code).length
  const focusCountrySelected = focusRows.some(s => !s.region_code)
  const focusCountryName = focusCountry ? ALL_COUNTRIES.find(c => c.code === focusCountry)?.name ?? focusCountry : ''
  const focusGroup = focus?.group ? activeGroups.find(g => g.id === focus.group) ?? null : null

  return (
    <div className="h-screen w-screen overflow-hidden bg-gray-950">
      {/* Header */}
      <header className="absolute top-0 left-0 right-0 z-20 bg-gradient-to-b from-gray-900/80 to-transparent">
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
                  <Button
                    variant="outline"
                    className={`border-white/20 ${
                      panelView === 'lists' || panelView === 'list-detail'
                        ? 'bg-white text-gray-900'
                        : 'bg-white/10 text-white hover:bg-white hover:text-gray-900'
                    }`}
                    onClick={() => setPanelView(panelView === 'lists' || panelView === 'list-detail' ? 'none' : 'lists')}
                  >
                    <List className="h-4 w-4 mr-2" />
                    My lists
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" className="relative h-9 w-9 rounded-full">
                        <Avatar className="h-9 w-9 border-2 border-white/20">
                          <AvatarImage src={profile?.avatar_url || undefined} alt={profile?.full_name || 'User'} />
                          <AvatarFallback className="bg-blue-600 text-white">
                            {getInitials(profile?.full_name)}
                          </AvatarFallback>
                        </Avatar>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="w-56" align="end">
                      <DropdownMenuLabel className="font-normal">
                        <div className="flex flex-col space-y-1">
                          <p className="text-sm font-medium leading-none">{profile?.full_name || 'User'}</p>
                          <p className="text-xs leading-none text-gray-500">{profile?.email}</p>
                        </div>
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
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
                <>
                  <Button
                    variant="ghost"
                    className="text-white hover:bg-white hover:text-gray-900"
                    onClick={() => { setAuthMode('signin'); setShowAuthDialog(true) }}
                  >
                    Sign in
                  </Button>
                  <Button
                    className="bg-blue-600 hover:bg-blue-700"
                    onClick={() => { setAuthMode('signup'); setShowAuthDialog(true) }}
                  >
                    Get started
                  </Button>
                </>
              )}
            </div>
        </div>
      </header>

      {/* Globe Section */}
      <div className="h-full w-full relative">
        <GlobeViewer
          selectedCountries={displayedCountries}
          countryColors={countryColors}
          onCountryClick={handleCountryClick}
          onRegionClick={handleRegionClick}
          focusCountry={focusCountry}
          className="absolute inset-0"
        />

        {/* Zoomed into a country: pick its regions for one group */}
        {focus && focusCountry && (
          <div className="absolute top-20 left-1/2 -translate-x-1/2 z-10 bg-white/95 rounded-lg shadow-lg pl-4 pr-2 py-2 flex items-center gap-3">
            <span className="text-xl">{getFlagEmoji(focusCountry)}</span>
            <div className="text-sm">
              <div className="flex items-center gap-2">
                <p className="font-medium text-gray-900">{focusCountryName}</p>
                {activeGroups.length > 0 && (
                  <label className="flex items-center gap-1.5 rounded-md border border-gray-200 pl-2 pr-1 py-0.5 text-xs text-gray-700" title="Group you're picking for">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: focusGroup?.color ?? DEFAULT_COLOR }} />
                    <select
                      className="bg-transparent outline-none cursor-pointer"
                      value={focus.group ?? ''}
                      onChange={(e) => setFocus({ country: focus.country, group: e.target.value || null })}
                    >
                      {activeGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                      <option value="">No group</option>
                    </select>
                  </label>
                )}
              </div>
              <p className="text-xs text-gray-500">
                {!focusCountrySelected
                  ? activeGroups.length > 0 ? 'Not in this group yet' : 'Not in your list'
                  : focusRegionCount > 0
                    ? `${regionNoun(focusCountry, focusRegionCount)} selected`
                    : `Whole country · click ${REGION_COUNTRIES[focusCountry]?.noun[1] ?? 'regions'} to pick them`}
              </p>
            </div>
            {focusCountrySelected ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-gray-500 hover:text-red-600"
                onClick={() => removeFromActive(rowKeyOf(focusCountry, null, focus.group))}
                title={`Remove ${focusCountryName}${focusRegionCount > 0 ? ` and its ${REGION_COUNTRIES[focusCountry]?.noun[1] ?? 'regions'}` : ''}${focusGroup ? ` from ${focusGroup.name}` : ''}`}
              >
                <Trash2 className="h-4 w-4 mr-1" />
                Remove
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => addToActive({ countryCode: focusCountry, countryName: focusCountryName }, focus.group)}
              >
                <Plus className="h-4 w-4 mr-1" />
                Add whole country
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setFocus(null)} title="Back to world (Esc)">
              <ChevronLeft className="h-4 w-4 mr-1" />
              World
            </Button>
          </div>
        )}

        <GroupFilter
          groups={activeGroups}
          activeGroup={activeGroup}
          onGroupChange={setActiveGroup}
        />

        {/* Floating info panel (collapsed) - for new selections only */}
        {panelView === 'none' && !editingListId && selections.length > 0 && (
          <button
            onClick={() => setPanelView('selection')}
            className="absolute bottom-6 right-6 z-10 bg-white rounded-lg shadow-lg px-4 py-3 flex items-center gap-3 hover:shadow-xl transition-shadow"
          >
            <div className="flex -space-x-2">
              {[...new Set(selections.filter(s => !s.region_code).map(s => s.country_code))].slice(0, 3).map((code) => (
                <span key={code} className="text-xl">
                  {getFlagEmoji(code)}
                </span>
              ))}
            </div>
            <div className="text-left">
              <p className="font-medium text-gray-900">
                {countCountries(selections)} {countCountries(selections) === 1 ? 'country' : 'countries'}
              </p>
              <p className="text-xs text-gray-500">Click to view</p>
            </div>
            <ChevronRight className="h-5 w-5 text-gray-400" />
          </button>
        )}

        {/* Instructions overlay (when no selections and not editing) */}
        {selections.length === 0 && !editingListId && isHydrated && panelView !== 'lists' && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 bg-white/95 rounded-lg shadow-lg px-6 py-4 text-center">
            <h2 className="text-lg font-semibold text-gray-900 mb-1">
              Create your country list
            </h2>
            <p className="text-gray-600 text-sm">
              Click on countries to select them, then save your list
            </p>
          </div>
        )}

        {/* Side panel - Selection */}
        {panelView === 'selection' && !editingListId && (
          <div className="absolute top-16 right-0 w-80 z-10 bg-white shadow-xl flex flex-col" style={{ height: 'calc(100vh - 4rem)' }}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
              <h3 className="font-medium text-gray-900">Your Selection</h3>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setPanelView('none')}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex-1 overflow-hidden">
              <CountryPanel
                selections={selections}
                groups={groups}
                onRemove={removeCountry}
                onUpdateNotes={updateNotes}
                onUpdateCountryGroup={updateCountryGroup}
                onAddGroup={addGroup}
                onUpdateGroup={updateGroup}
                onRemoveGroup={removeGroup}
                onAddCountry={(code, name) => addCountry(code, name, null)}
                onSave={handleSaveClick}
                showSaveButton={selections.length > 0}
              />
            </div>
          </div>
        )}

        {/* Side panel - Lists */}
        {panelView === 'lists' && (
          <div className="absolute top-16 right-0 w-80 z-10 bg-white shadow-xl flex flex-col" style={{ height: 'calc(100vh - 4rem)' }}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
              <h3 className="font-medium text-gray-900">My lists</h3>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setPanelView('none')}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="p-4 border-b border-gray-200">
              <Button className="w-full" onClick={handleNewList}>
                New list
              </Button>
            </div>
            <ScrollArea className="flex-1">
              {isLoadingLists ? (
                <div className="p-4 text-center text-gray-500">Loading...</div>
              ) : lists.length === 0 ? (
                <div className="p-4 text-center text-gray-500">No lists yet</div>
              ) : (
                <div className="p-2 space-y-2">
                  {lists.map((list) => (
                    <div
                      key={list.id}
                      className="p-3 rounded-lg border border-gray-200 hover:border-blue-300 hover:bg-blue-50 cursor-pointer transition-colors group"
                      onClick={() => fetchListDetail(list.id)}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-medium text-gray-900">{list.name}</p>
                          <p className="text-xs text-gray-500">
                            {list.country_count} {list.country_count === 1 ? 'country' : 'countries'}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500"
                          onClick={(e) => { e.stopPropagation(); handleDeleteList(list.id) }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>
        )}

        {/* Side panel - List Detail/Edit */}
        {panelView === 'list-detail' && selectedList && (
          <ListDetailPanel
            selectedList={selectedList}
            editSelections={editSelections}
            setEditSelections={setEditSelections}
            editGroups={editGroups}
            setEditGroups={setEditGroups}
            onBack={handleBackToLists}
            onClose={() => setPanelView('none')}
            onSave={handleSaveListChanges}
            isSaving={isSavingChanges}
          />
        )}

        {/* Bottom CTA - for new selections only */}
        {selections.length > 0 && !editingListId && panelView !== 'selection' && (
          <div className="absolute bottom-6 left-32 z-10">
            <Button
              size="lg"
              className="bg-blue-600 hover:bg-blue-700 shadow-lg"
              onClick={handleSaveClick}
            >
              Save list
            </Button>
          </div>
        )}
      </div>

      {/* Save Dialog */}
      <SavePromptDialog
        open={showSaveDialog}
        onOpenChange={setShowSaveDialog}
        onSave={handleSaveList}
        countryCount={countCountries(selections)}
      />

      {/* Auth Dialog */}
      <AuthDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        mode={authMode}
      />

      {/* Group Selector Popup */}
      {pendingCountry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setPendingCountry(null)} />
          <div className="relative bg-white rounded-lg shadow-xl p-4 w-72">
            <h3 className="font-medium text-gray-900 mb-1">
              {pendingCountry.focusAfter ? pendingCountry.countryName : `Add ${targetName(pendingCountry)}`}
            </h3>
            <p className="text-sm text-gray-500 mb-3">
              {pendingCountry.focusAfter
                ? `Which group are you picking ${REGION_COUNTRIES[pendingCountry.countryCode]?.noun[1] ?? 'regions'} for?`
                : 'Select a group for this country'}
            </p>
            <div className="space-y-2">
              <button
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 hover:bg-gray-50 text-left"
                onClick={() => handleSelectGroup(null)}
              >
                <div className="w-4 h-4 rounded-full" style={{ backgroundColor: DEFAULT_COLOR }} />
                <span className="text-sm">No group</span>
                {pendingCountry.focusAfter && <PickedCount list={allSelections} countryCode={pendingCountry.countryCode} groupId={null} />}
              </button>
              {(editingListId ? editGroups : groups).map((g) => (
                <button
                  key={g.id}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-200 hover:bg-gray-50 text-left"
                  onClick={() => handleSelectGroup(g.id)}
                >
                  <div className="w-4 h-4 rounded-full" style={{ backgroundColor: g.color }} />
                  <span className="text-sm">{g.name}</span>
                  {pendingCountry.focusAfter && <PickedCount list={allSelections} countryCode={pendingCountry.countryCode} groupId={g.id} />}
                </button>
              ))}
            </div>
            <Button
              variant="ghost"
              className="w-full mt-2 text-gray-500"
              onClick={() => setPendingCountry(null)}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* About Dialog */}
      <Dialog open={showAboutDialog} onOpenChange={setShowAboutDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-blue-600 flex items-center justify-center">
                <Globe className="h-4 w-4 text-white" />
              </div>
              MyCountryList
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 text-sm text-gray-600">
            <p>
              Build your personal country lists on an interactive 3D globe. It&apos;s free.
            </p>
            <div className="space-y-2">
              <p><strong className="text-gray-900">Features:</strong></p>
              <ul className="list-disc list-inside space-y-1 ml-2">
                <li>Click countries on the globe to add them to your list</li>
                <li>Use &quot;Add country&quot; search to find any country, including small ones like Vatican City</li>
                <li>Create custom groups with different colors to organize countries</li>
                <li>Add personal notes to each country</li>
                <li>Save multiple lists and share them with friends</li>
              </ul>
            </div>
            <div className="space-y-2">
              <p><strong className="text-gray-900">Ideas for lists:</strong></p>
              <ul className="list-disc list-inside space-y-1 ml-2">
                <li>Countries you&apos;ve visited</li>
                <li>Travel bucket list destinations</li>
                <li>Places you&apos;ve lived or worked</li>
                <li>Countries with friends or family</li>
              </ul>
            </div>
            <div className="pt-2 border-t border-gray-200">
              <a
                href="https://x.com/strzibnyj"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:text-blue-800 font-medium"
              >
                Made by Josef
              </a>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// List Detail Panel Component
interface ListDetailPanelProps {
  selectedList: CountryListWithCountries
  editSelections: UnsavedCountrySelection[]
  setEditSelections: React.Dispatch<React.SetStateAction<UnsavedCountrySelection[]>>
  editGroups: CountryGroup[]
  setEditGroups: React.Dispatch<React.SetStateAction<CountryGroup[]>>
  onBack: () => void
  onClose: () => void
  onSave: () => void
  isSaving?: boolean
}

function ListDetailPanel({
  selectedList,
  editSelections,
  setEditSelections,
  editGroups,
  setEditGroups,
  onBack,
  onClose,
  onSave,
  isSaving = false,
}: ListDetailPanelProps) {
  const { toast } = useToast()
  const [showAddGroup, setShowAddGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [newGroupColor, setNewGroupColor] = useState<string>(GROUP_COLORS[0].value)
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [editGroupName, setEditGroupName] = useState('')
  const [editGroupColor, setEditGroupColor] = useState('')
  const [showDescriptionDialog, setShowDescriptionDialog] = useState(false)
  const [nameValue, setNameValue] = useState(selectedList.name)
  const [descriptionValue, setDescriptionValue] = useState(selectedList.description || '')
  const [showAddCountry, setShowAddCountry] = useState(false)
  const [countrySearch, setCountrySearch] = useState('')
  const [showShareDialog, setShowShareDialog] = useState(false)
  const [isPublic, setIsPublic] = useState(selectedList.is_public)
  const [isDiscoverable, setIsDiscoverable] = useState(selectedList.is_discoverable)

  // Filter countries that aren't already selected
  const availableCountries = useMemo(() => {
    const selectedCodes = new Set(editSelections.filter(s => !s.region_code).map(s => s.country_code))
    return ALL_COUNTRIES
      .filter(c => !selectedCodes.has(c.code))
      .filter(c =>
        countrySearch.length === 0 ||
        c.name.toLowerCase().includes(countrySearch.toLowerCase()) ||
        c.code.toLowerCase().includes(countrySearch.toLowerCase())
      )
      .slice(0, 20)
  }, [editSelections, countrySearch])

  const handleAddCountry = (code: string, name: string) => {
    setEditSelections(prev => [...prev, {
      country_code: code,
      country_name: name,
      notes: '',
      color: DEFAULT_COLOR,
      group_id: null,
    }])
    setShowAddCountry(false)
    setCountrySearch('')
  }

  const handleSaveListDetails = async () => {
    if (!nameValue.trim()) {
      toast({ title: 'Error', description: 'Name cannot be empty', variant: 'destructive' })
      return
    }
    try {
      const response = await fetch(`/api/lists/${selectedList.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nameValue, description: descriptionValue }),
      })
      if (response.ok) {
        toast({ title: 'List updated' })
        setShowDescriptionDialog(false)
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to update list', variant: 'destructive' })
    }
  }

  const handleShare = () => {
    setShowShareDialog(true)
  }

  const handleAddGroup = () => {
    if (newGroupName.trim()) {
      const newGroup: CountryGroup = {
        id: crypto.randomUUID(),
        name: newGroupName.trim(),
        color: newGroupColor,
      }
      setEditGroups(prev => [...prev, newGroup])
      setNewGroupName('')
      setNewGroupColor(GROUP_COLORS[0].value)
      setShowAddGroup(false)
    }
  }

  const startEditGroup = (group: CountryGroup) => {
    setEditingGroupId(group.id)
    setEditGroupName(group.name)
    setEditGroupColor(group.color)
  }

  const saveEditGroup = () => {
    if (editingGroupId && editGroupName.trim()) {
      setEditGroups(prev => prev.map(g =>
        g.id === editingGroupId ? { ...g, name: editGroupName.trim(), color: editGroupColor } : g
      ))
      // Update colors for countries in this group
      setEditSelections(prev => prev.map(c =>
        c.group_id === editingGroupId ? { ...c, color: editGroupColor } : c
      ))
      setEditingGroupId(null)
    }
  }

  const handleRemoveGroup = (groupId: string) => {
    setEditGroups(prev => prev.filter(g => g.id !== groupId))
    setEditSelections(prev => removeGroupSelections(prev, groupId))
  }

  const handleUpdateCountryGroup = (key: string, groupId: string | null) => {
    const group = groupId ? editGroups.find(g => g.id === groupId) ?? null : null
    setEditSelections(prev => setSelectionGroup(prev, key, group))
  }

  const handleRemove = (key: string) => setEditSelections(prev => removeSelection(prev, key))
  const handleUpdateNotes = (key: string, notes: string) => setEditSelections(prev => updateSelection(prev, key, { notes }))

  // Sections per group; a country with regions (US) appears in every group one of its
  // regions is in, with just that group's regions nested under it
  const ungroupedCountries = groupSection(editSelections, null)
  const groupedCountries = editGroups.map(group => {
    const countries = groupSection(editSelections, group.id)
    return { group, countries, count: countries.length }
  })

  return (
    <div className="absolute top-16 right-0 w-80 z-10 bg-white shadow-xl flex flex-col" style={{ height: 'calc(100vh - 4rem)' }}>
      <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-200">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onBack}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1">
          <h3 className="font-medium text-gray-900">{nameValue}</h3>
          <p className="text-xs text-gray-500">{countCountries(editSelections)} countries</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className={`h-8 w-8 ${descriptionValue ? 'text-amber-500' : ''}`}
          onClick={() => setShowDescriptionDialog(true)}
          title="Edit description"
        >
          <FileText className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={handleShare} title="Copy share link">
          <Share2 className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      {/* Add Country Search */}
      <div className="px-4 py-2 border-b border-gray-100">
        <DropdownMenu open={showAddCountry} onOpenChange={setShowAddCountry}>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="w-full h-8 text-xs justify-start">
              <Search className="h-3 w-3 mr-2" />
              Add country...
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64 p-2" align="start">
            <Input
              placeholder="Search countries..."
              value={countrySearch}
              onChange={(e) => setCountrySearch(e.target.value)}
              className="h-8 text-sm mb-2"
              onClick={(e) => e.stopPropagation()}
              autoFocus
            />
            <div className="max-h-48 overflow-y-auto">
              {countrySearch.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-2">
                  Type to search countries...
                </p>
              ) : availableCountries.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-2">
                  No matches found
                </p>
              ) : (
                availableCountries.map((country) => (
                  <button
                    key={country.code}
                    className="w-full flex items-center gap-2 px-2 py-1.5 text-sm hover:bg-gray-100 rounded"
                    onClick={() => handleAddCountry(country.code, country.name)}
                  >
                    <span>{getFlagEmoji(country.code)}</span>
                    <span>{country.name}</span>
                    <span className="text-gray-400 text-xs ml-auto">{country.code}</span>
                  </button>
                ))
              )}
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-4 space-y-4">
          {/* Groups Section */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-medium text-gray-700">Groups</h4>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => setShowAddGroup(!showAddGroup)}
              >
                <Plus className="h-3 w-3 mr-1" />
                Add Group
              </Button>
            </div>

            {/* Add Group Form */}
            {showAddGroup && (
              <div className="mb-3 p-3 bg-gray-50 rounded-lg space-y-2">
                <Input
                  placeholder="Group name..."
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  className="h-8 text-sm"
                  onKeyDown={(e) => e.key === 'Enter' && handleAddGroup()}
                />
                <div className="flex gap-1">
                  {GROUP_COLORS.map((c) => (
                    <button
                      key={c.value}
                      className="w-6 h-6 rounded-full border-2 flex items-center justify-center transition-transform hover:scale-110"
                      style={{
                        backgroundColor: c.value,
                        borderColor: newGroupColor === c.value ? 'white' : 'transparent',
                        boxShadow: newGroupColor === c.value ? `0 0 0 2px ${c.value}` : 'none',
                      }}
                      onClick={() => setNewGroupColor(c.value)}
                      title={c.name}
                    >
                      {newGroupColor === c.value && <Check className="h-3 w-3 text-white" />}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" className="h-7 text-xs flex-1" onClick={handleAddGroup}>
                    Create
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setShowAddGroup(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {/* Group List */}
            {editGroups.length === 0 && !showAddGroup && (
              <p className="text-xs text-gray-400 mb-3">No groups yet. Countries will be red by default.</p>
            )}

            {groupedCountries.map(({ group, countries, count }) => (
              <div key={group.id} className="mb-3">
                {editingGroupId === group.id ? (
                  <div className="p-2 bg-gray-50 rounded-lg space-y-2 mb-2">
                    <Input
                      value={editGroupName}
                      onChange={(e) => setEditGroupName(e.target.value)}
                      className="h-7 text-sm"
                    />
                    <div className="flex gap-1">
                      {GROUP_COLORS.map((c) => (
                        <button
                          key={c.value}
                          className="w-5 h-5 rounded-full border-2 flex items-center justify-center"
                          style={{
                            backgroundColor: c.value,
                            borderColor: editGroupColor === c.value ? 'white' : 'transparent',
                            boxShadow: editGroupColor === c.value ? `0 0 0 2px ${c.value}` : 'none',
                          }}
                          onClick={() => setEditGroupColor(c.value)}
                        >
                          {editGroupColor === c.value && <Check className="h-2 w-2 text-white" />}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" className="h-6 text-xs flex-1" onClick={saveEditGroup}>Save</Button>
                      <Button size="sm" variant="outline" className="h-6 text-xs" onClick={() => setEditingGroupId(null)}>Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="flex items-center gap-2 p-2 rounded-lg hover:bg-gray-50 group"
                    style={{ borderLeft: `4px solid ${group.color}` }}
                  >
                    <div className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: group.color }} />
                    <span className="text-sm font-medium flex-1">{group.name}</span>
                    <span className="text-xs text-gray-400">{count}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 opacity-0 group-hover:opacity-100"
                      onClick={() => startEditGroup(group)}
                    >
                      <Pencil className="h-3 w-3" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 opacity-0 group-hover:opacity-100 text-red-500"
                      onClick={() => handleRemoveGroup(group.id)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                )}

                {/* Countries in this group */}
                {countries.map(({ row, regions }) => (
                  <CountryItemEdit
                    key={rowKey(row)}
                    country={row}
                    regions={regions}
                    groups={editGroups}
                    onRemove={handleRemove}
                    onUpdateGroup={handleUpdateCountryGroup}
                    onUpdateNotes={handleUpdateNotes}
                  />
                ))}
              </div>
            ))}
          </div>

          {/* Ungrouped Countries */}
          {ungroupedCountries.length > 0 && (
            <div>
              <h4 className="text-sm font-medium text-gray-700 mb-2">
                {editGroups.length > 0 ? 'Ungrouped' : 'Countries'}
              </h4>
              {ungroupedCountries.map(({ row, regions }) => (
                <CountryItemEdit
                  key={rowKey(row)}
                  country={row}
                  regions={regions}
                  groups={editGroups}
                  onRemove={handleRemove}
                  onUpdateGroup={handleUpdateCountryGroup}
                  onUpdateNotes={handleUpdateNotes}
                />
              ))}
            </div>
          )}

          {editSelections.length === 0 && (
            <p className="text-center text-gray-500 text-sm py-4">Click countries on the globe to add them</p>
          )}
        </div>
      </ScrollArea>

      <div className="p-4 border-t border-gray-200">
        <Button className="w-full" onClick={onSave} disabled={isSaving}>
          {isSaving ? 'Saving...' : 'Save changes'}
        </Button>
      </div>

      {/* List Details Dialog */}
      <Dialog open={showDescriptionDialog} onOpenChange={setShowDescriptionDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit list details</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">Name</label>
              <Input
                value={nameValue}
                onChange={(e) => setNameValue(e.target.value)}
                placeholder="List name"
                className="text-sm"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">Description</label>
              <Textarea
                placeholder="Add a description for this list..."
                value={descriptionValue}
                onChange={(e) => setDescriptionValue(e.target.value)}
                className="min-h-[100px] text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowDescriptionDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveListDetails}>
              Save
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Share Dialog */}
      <Dialog open={showShareDialog} onOpenChange={setShowShareDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Share list</DialogTitle>
          </DialogHeader>
          <div className="space-y-5 pt-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="share-public" className="cursor-pointer flex-1">
                <div>
                  <span className="text-sm font-medium text-gray-900">Public</span>
                  <p className="text-xs text-gray-500 font-normal">Anyone with the link can view</p>
                </div>
              </Label>
              <Switch
                id="share-public"
                checked={isPublic}
                onCheckedChange={async (checked) => {
                  const updates: { is_public: boolean; is_discoverable?: boolean } = { is_public: checked }
                  if (!checked) updates.is_discoverable = false
                  try {
                    const response = await fetch(`/api/lists/${selectedList.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(updates),
                    })
                    if (!response.ok) throw new Error()
                    const data = await response.json()
                    setIsPublic(data.list.is_public)
                    setIsDiscoverable(data.list.is_discoverable)
                  } catch {
                    toast({ title: 'Error', description: 'Failed to update visibility', variant: 'destructive' })
                  }
                }}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="share-discoverable" className="cursor-pointer flex-1">
                <div>
                  <span className="text-sm font-medium text-gray-900">Discoverable</span>
                  <p className="text-xs text-gray-500 font-normal">Appears on the public browse page</p>
                </div>
              </Label>
              <Switch
                id="share-discoverable"
                checked={isDiscoverable}
                disabled={!isPublic}
                onCheckedChange={async (checked) => {
                  try {
                    const response = await fetch(`/api/lists/${selectedList.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ is_discoverable: checked }),
                    })
                    if (!response.ok) throw new Error()
                    const data = await response.json()
                    setIsDiscoverable(data.list.is_discoverable)
                  } catch {
                    toast({ title: 'Error', description: 'Failed to update visibility', variant: 'destructive' })
                  }
                }}
              />
            </div>
            {isPublic && (
              <div className="rounded-md border border-gray-200 bg-gray-50 p-3">
                <p className="text-xs text-gray-500 mb-1.5">Public link</p>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={typeof window !== 'undefined' ? `${window.location.origin}/public/${selectedList.id}` : `/public/${selectedList.id}`}
                    className="text-xs bg-white border border-gray-200 rounded px-2 py-1.5 flex-1 min-w-0 overflow-hidden text-ellipsis outline-none"
                    onFocus={(e) => e.target.select()}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={() => {
                      navigator.clipboard.writeText(`${window.location.origin}/public/${selectedList.id}`)
                      toast({ title: 'Link copied' })
                    }}
                  >
                    Copy
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// Country item for edit panel
interface CountryItemEditProps {
  country: UnsavedCountrySelection
  /** Regions of this country in the list (e.g. US states), shown nested. */
  regions?: UnsavedCountrySelection[]
  groups: CountryGroup[]
  onRemove: (key: string) => void
  onUpdateGroup: (key: string, groupId: string | null) => void
  onUpdateNotes: (key: string, notes: string) => void
}

function CountryItemEdit({ country, regions = [], groups, onRemove, onUpdateGroup, onUpdateNotes }: CountryItemEditProps) {
  const [showGroupSelect, setShowGroupSelect] = useState(false)
  const [showNotesDialog, setShowNotesDialog] = useState(false)
  const [notesValue, setNotesValue] = useState(country.notes)
  const key = rowKey(country)
  const isRegion = !!country.region_code

  const handleSaveNotes = () => {
    onUpdateNotes(key, notesValue)
    setShowNotesDialog(false)
  }

  return (
    <div
      className={isRegion ? 'bg-white rounded-md p-2 mt-1.5' : 'bg-gray-50 rounded-lg p-3 ml-2 mb-2'}
      style={{ borderLeft: `4px solid ${country.color}` }}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {isRegion ? (
            <span className="text-[10px] font-semibold text-gray-500 border border-gray-200 rounded px-1">{country.region_code!.split('-')[1]}</span>
          ) : (
            <span className="text-lg">{getFlagEmoji(country.country_code)}</span>
          )}
          <span className="font-medium text-gray-900 text-sm">{country.country_name}</span>
          {regions.length > 0 && (
            <span className="text-xs text-gray-400 shrink-0">{regionNoun(country.country_code, regions.length)}</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className={`h-6 w-6 ${country.notes ? 'text-amber-500' : 'text-gray-400'}`}
            onClick={() => { setNotesValue(country.notes); setShowNotesDialog(true) }}
            title="Edit notes"
          >
            <MessageSquare className="h-4 w-4" />
          </Button>
          {groups.length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-gray-400"
              onClick={() => setShowGroupSelect(!showGroupSelect)}
              title="Change group"
            >
              <div
                className="w-4 h-4 rounded-full border-2 border-gray-300"
                style={{ backgroundColor: country.color }}
              />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-gray-400 hover:text-red-500"
            onClick={() => onRemove(key)}
            title={!isRegion && REGION_COUNTRIES[country.country_code] ? `Remove ${country.country_name} and all its ${REGION_COUNTRIES[country.country_code].noun[1]}` : 'Remove'}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Notes preview */}
      {country.notes && (
        <p className="text-xs text-gray-500 mt-1 truncate">{country.notes}</p>
      )}

      {/* Group selector */}
      {showGroupSelect && groups.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          <button
            className={`px-2 py-1 text-xs rounded border ${!country.group_id ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}
            onClick={() => { onUpdateGroup(key, null); setShowGroupSelect(false) }}
          >
            None
          </button>
          {groups.map((g) => (
            <button
              key={g.id}
              className={`px-2 py-1 text-xs rounded border flex items-center gap-1 ${country.group_id === g.id ? 'border-gray-800 bg-gray-100' : 'border-gray-200'}`}
              onClick={() => { onUpdateGroup(key, g.id); setShowGroupSelect(false) }}
            >
              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: g.color }} />
              {g.name}
            </button>
          ))}
        </div>
      )}

      {/* Notes dialog */}
      <Dialog open={showNotesDialog} onOpenChange={setShowNotesDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span className="text-xl">{getFlagEmoji(country.country_code)}</span>
              {country.country_name}
            </DialogTitle>
          </DialogHeader>
          <Textarea
            placeholder="Add notes about this country..."
            value={notesValue}
            onChange={(e) => setNotesValue(e.target.value)}
            className="min-h-[120px] text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowNotesDialog(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveNotes}>
              Save notes
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Regions (US states), each with its own notes and group */}
      {regions.map((region) => (
        <CountryItemEdit
          key={rowKey(region)}
          country={region}
          groups={groups}
          onRemove={onRemove}
          onUpdateGroup={onUpdateGroup}
          onUpdateNotes={onUpdateNotes}
        />
      ))}
    </div>
  )
}

/** In the group popup: what a group already has of a country, e.g. "3 states" or "whole country". */
function PickedCount({ list, countryCode, groupId }: { list: UnsavedCountrySelection[]; countryCode: string; groupId: string | null }) {
  const rows = list.filter(s => s.country_code === countryCode && (s.group_id ?? null) === groupId)
  if (rows.length === 0) return null
  const regions = rows.filter(s => s.region_code).length
  return <span className="ml-auto text-xs text-gray-400">{regions > 0 ? regionNoun(countryCode, regions) : 'whole country'}</span>
}

function getFlagEmoji(countryCode: string): string {
  if (!countryCode || countryCode.length !== 2) return ''
  const codePoints = countryCode
    .toUpperCase()
    .split('')
    .map(char => 127397 + char.charCodeAt(0))
  return String.fromCodePoint(...codePoints)
}

function getInitials(name: string | null | undefined): string {
  if (!name) return 'U'
  return name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}
