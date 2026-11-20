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
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { AboutDialog } from "@/components/editor/about-dialog"
import { shortcutLabel } from "@/src/lib/platform"

interface TopBarProps {
  filename: string
  isDirty: boolean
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
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-sm">
              File
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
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
        </DropdownMenu>

        {/* Edit Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-sm">
              Edit
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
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
        </DropdownMenu>

        {/* View Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-sm">
              View
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuItem onClick={onToggleViewMode}>
              {viewMode === "page" ? "Switch to Pageless View" : "Switch to Page View"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Help Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-8 gap-1 px-2 text-sm">
              Help
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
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
        </DropdownMenu>
      </div>

      {/* Center section: Filename */}
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
        <span className="truncate text-sm text-muted-foreground">{filename}</span>
        {isDirty && (
          <span
            className="h-1.5 w-1.5 rounded-full bg-muted-foreground"
            title="Unsaved changes"
            aria-label="Unsaved changes"
          />
        )}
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
