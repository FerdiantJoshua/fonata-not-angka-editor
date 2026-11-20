"use client"

import { useState } from "react"
import {
  Info,
  File,
  FileText,
  Download,
  Upload,
  Settings,
  ChevronDown,
  Undo2,
  Redo2,
  BookOpen,
  Keyboard,
  Printer,
  History,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { TapDropdownMenu } from "@/components/editor/tap-dropdown-menu"
import { AboutDialog } from "@/components/editor/about-dialog"
import { shortcutLabel } from "@/src/lib/platform"
import type { RecentScoreEntry } from "@/src/io/recent-scores"

// "2 min ago" style label for a Recent entry's storedAt.
function relativeTimeLabel(iso: string, now = Date.now()): string {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return new Date(iso).toLocaleDateString()
}

interface TopBarProps {
  filename: string
  isDirty: boolean
  hasFile: boolean   // the score was saved or opened at least once (has a file name)
  recentScores: RecentScoreEntry[]
  recentScoresUnavailable: boolean
  onFileMenuOpen: () => void
  onOpenRecent: (entry: RecentScoreEntry) => void
  onRemoveRecent: (id: string) => void
  onNewFile: () => void
  onOpenFile: () => void
  onSaveFile: () => void
  onExportPdf: () => void
  onExportMusicXml: () => void
  onImportMusicXml: () => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  onShowShortcuts: () => void
  onShowQuickGuide: () => void
  onOpenSettings: () => void
  viewMode: "page" | "pageless"
  onToggleViewMode: () => void
}

export function TopBar({
  filename,
  isDirty,
  hasFile,
  recentScores,
  recentScoresUnavailable,
  onFileMenuOpen,
  onOpenRecent,
  onRemoveRecent,
  onNewFile,
  onOpenFile,
  onSaveFile,
  onExportPdf,
  onExportMusicXml,
  onImportMusicXml,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onShowShortcuts,
  onShowQuickGuide,
  onOpenSettings,
  viewMode,
  onToggleViewMode,
}: TopBarProps) {
  const [aboutOpen, setAboutOpen] = useState(false)
  return (
    <header className="relative flex h-12 items-center justify-between gap-2 overflow-x-auto border-b border-border bg-card px-3">
      {/* Left section: Logo + File menu */}
      <div className="flex shrink-0 items-center gap-1">
        {/* Logo */}
        <div className="flex items-center gap-2 px-2">
          <img src="/apple-touch-icon.png" alt="" className="h-7 w-7 rounded-md" />
          <span className="text-sm font-semibold tracking-tight">Fonata</span>
        </div>

        <div className="mx-2 h-5 w-px bg-border" />

        {/* File Menu */}
        <TapDropdownMenu
          onOpenChange={(open) => { if (open) onFileMenuOpen() }}
          trigger={
            <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-sm">
              File
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          }
        >
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onClick={onNewFile}>
              <File className="mr-2 h-4 w-4" />
              New Score
              <DropdownMenuShortcut>{shortcutLabel("Ctrl+N")}</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onOpenFile}>
              <Upload className="mr-2 h-4 w-4" />
              Open...
              <DropdownMenuShortcut>{shortcutLabel("Ctrl+O")}</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <History className="mr-2 h-4 w-4" />
                Recent
              </DropdownMenuSubTrigger>
              {/* Portaled: the File menu's overflow clips a nested submenu. */}
              <DropdownMenuPortal>
                <DropdownMenuSubContent className="w-72">
                  {recentScoresUnavailable ? (
                    <div className="px-2 py-1.5 text-xs text-muted-foreground">
                      Recent scores aren't available in this browser (storage is blocked).
                    </div>
                  ) : recentScores.length === 0 ? (
                    <div className="px-2 py-1.5 text-xs text-muted-foreground">
                      Scores you replace with New or Open are kept here, in this browser.
                    </div>
                  ) : (
                    recentScores.map((entry) => (
                      // Remove is its own menu item. A button nested in the entry also opened
                      // the score: Radix selects an item on pointer-up.
                      <div key={entry.id} className="flex items-stretch gap-0.5">
                        <DropdownMenuItem onSelect={() => onOpenRecent(entry)} className="min-w-0 flex-1">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm">{entry.title}</div>
                            <div className="truncate text-xs text-muted-foreground">
                              {relativeTimeLabel(entry.storedAt)}
                              {entry.notInFile ? " · not in a file" : entry.filename ? ` · ${entry.filename}` : ""}
                            </div>
                          </div>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={(event) => { event.preventDefault(); onRemoveRecent(entry.id) }}   // keep the menu open
                          className="shrink-0 px-2"
                          title="Remove from Recent (permanent)"
                          aria-label={`Remove ${entry.title} from Recent`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </DropdownMenuItem>
                      </div>
                    ))
                  )}
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onSaveFile}>
              <FileText className="mr-2 h-4 w-4" />
              Save
              <DropdownMenuShortcut>{shortcutLabel("Ctrl+S")}</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onExportPdf}>
              <Printer className="mr-2 h-4 w-4" />
              Print / Export PDF...
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onImportMusicXml} disabled>
              <Upload className="mr-2 h-4 w-4" />
              Import MusicXML...
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onExportMusicXml} disabled>
              <Download className="mr-2 h-4 w-4" />
              Export MusicXML
            </DropdownMenuItem>
          </DropdownMenuContent>
        </TapDropdownMenu>

        {/* Edit Menu */}
        <TapDropdownMenu
          trigger={
            <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-sm">
              Edit
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          }
        >
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuItem onClick={onUndo} disabled={!canUndo}>
              <Undo2 className="mr-2 h-4 w-4" />
              Undo
              <DropdownMenuShortcut>{shortcutLabel("Ctrl+Z")}</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onRedo} disabled={!canRedo}>
              <Redo2 className="mr-2 h-4 w-4" />
              Redo
              <DropdownMenuShortcut>{shortcutLabel("Ctrl+Y")}</DropdownMenuShortcut>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </TapDropdownMenu>

        {/* View Menu */}
        <TapDropdownMenu
          trigger={
            <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-sm">
              View
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          }
        >
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuItem onClick={onToggleViewMode}>
              {viewMode === "page" ? "Switch to Pageless View" : "Switch to Page View"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </TapDropdownMenu>

        {/* Help Menu */}
        <TapDropdownMenu
          trigger={
            <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-sm">
              Help
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          }
        >
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onClick={onShowQuickGuide}>
              <BookOpen className="mr-2 h-4 w-4" />
              Quick Guide
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onShowShortcuts}>
              <Keyboard className="mr-2 h-4 w-4" />
              Keyboard Shortcuts
              <DropdownMenuShortcut>?</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setAboutOpen(true)}>
              <Info className="mr-2 h-4 w-4" />
              About Fonata
            </DropdownMenuItem>
          </DropdownMenuContent>
        </TapDropdownMenu>
      </div>

      {/* Filename: keeps ~16 characters + side margins. A narrow screen scrolls the bar
          instead of squeezing the name away. Longer names truncate. */}
      <div className="flex flex-1 items-center justify-center gap-1.5 px-3">
        <span className="min-w-[16ch] truncate text-center text-sm text-muted-foreground">{filename}</span>
        {/* Spec §3.18: every edit is kept in this browser. Only Save puts it in a file. */}
        {isDirty ? (
          <span
            className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"
            title={`Kept in this browser, but not in a file yet. Save (${shortcutLabel("Ctrl+S")}) downloads a .fonata file.`}
          >
            Not in a file
          </span>
        ) : hasFile ? (
          <span className="shrink-0 text-xs text-muted-foreground" title="No changes since the last Save or Open.">
            Saved to file
          </span>
        ) : null}
      </div>

      {/* Right section: Guide + Shortcuts + Export + Settings */}
      <div className="flex shrink-0 items-center gap-2">
        {/* Visible on purpose: the guide used to live only inside the Help menu, where new users missed it.
            Two buttons: Guide = how to do common tasks, Shortcuts = the full key list. */}
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 px-3"
          onClick={onShowQuickGuide}
          title="Quick guide: how to do common tasks"
        >
          <BookOpen className="h-3.5 w-3.5" />
          Guide
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 px-3"
          onClick={onShowShortcuts}
          title="Keyboard shortcuts (?)"
        >
          <Keyboard className="h-3.5 w-3.5" />
          Shortcuts
        </Button>
        <Button
          variant="default"
          size="sm"
          className="h-8 gap-1.5 px-3"
          onClick={onExportPdf}
        >
          <Download className="h-3.5 w-3.5" />
          Export PDF
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onOpenSettings}
        >
          <Settings className="h-4 w-4" />
          <span className="sr-only">Settings</span>
        </Button>
      </div>
      <AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} />
    </header>
  )
}
