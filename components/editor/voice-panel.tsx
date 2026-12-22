"use client"

import { useState } from "react"
import { cn } from "@/lib/utils"
import {
  Eye,
  EyeOff,
  GripVertical,
  Plus,
  MoreHorizontal,
  Trash2,
  Settings2,
  ChevronUp,
  ChevronDown,
  ListMusic,
  Split,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { TapDropdownMenu } from "@/components/editor/tap-dropdown-menu"
import type { Part } from "@/src/model"

interface VoicePanelProps {
  parts: Part[]
  activePartId: string
  activeLyricLine: number
  onVoiceSelect: (id: string) => void
  onVoiceToggleVisibility: (id: string) => void
  onVoiceAdd: () => void
  onVoiceRemove: (id: string) => void
  onVoiceRename: (id: string, name: string) => void
  onVoiceColorChange: (id: string, color: string) => void
  onVoiceReorder: (partId: string, toIndex: number) => void
  onToggleHideEmptyVerses: (partId: string) => void
  onToggleHideWhenEmpty: (partId: string) => void
  // Opens the Extract divisi dialog for this part (spec §3.14).
  onExtractDivisi: (partId: string) => void
  onVerseAdd: (partId: string) => void
  onVerseRemove: (partId: string, verseIndex: number) => void
  onVerseSelect: (partId: string, verseIndex: number) => void
  onVerseMove: (partId: string, fromIndex: number, toIndex: number) => void
  isCollapsed: boolean
  onToggleCollapse: () => void
}

// Resolve any CSS color (hex, rgb, var(--voice-*) with oklch values, …) to #rrggbb
// so it can seed a native <input type="color"> (which only accepts 6-digit hex).
function resolveColorToHex(color: string): string {
  if (/^#[0-9a-fA-F]{6}$/.test(color)) return color
  if (typeof document === "undefined") return "#1a1a1a"
  try {
    // Step 1: resolve var() / relative colors against the document.
    const probe = document.createElement("span")
    probe.style.color = color
    document.body.appendChild(probe)
    const computed = getComputedStyle(probe).color
    probe.remove()
    // Step 2: paint a 1×1 canvas and read the pixel back. Unlike fillStyle
    // serialization, this normalizes modern color spaces (oklch, …) to sRGB bytes.
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (ctx) {
      ctx.fillStyle = computed
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
      const hex = (n: number) => n.toString(16).padStart(2, "0")
      return `#${hex(r)}${hex(g)}${hex(b)}`
    }
  } catch {
    // fall through
  }
  return "#1a1a1a"
}

export function VoicePanel({
  parts,
  activePartId,
  activeLyricLine,
  onVoiceSelect,
  onVoiceToggleVisibility,
  onVoiceAdd,
  onVoiceRemove,
  onVoiceRename,
  onVoiceColorChange,
  onVoiceReorder,
  onToggleHideEmptyVerses,
  onToggleHideWhenEmpty,
  onExtractDivisi,
  onVerseAdd,
  onVerseRemove,
  onVerseSelect,
  onVerseMove,
  isCollapsed,
  onToggleCollapse,
}: VoicePanelProps) {
  const [editingPartId, setEditingPartId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState("")
  const [draggingPartId, setDraggingPartId] = useState<string | null>(null)
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)

  const handleStartEdit = (part: Part) => {
    setEditingPartId(part.id)
    setEditValue(part.name)
  }

  const handleFinishEdit = () => {
    if (editingPartId && editValue.trim()) {
      onVoiceRename(editingPartId, editValue.trim())
    }
    setEditingPartId(null)
    setEditValue("")
  }

  if (isCollapsed) {
    return (
      <div className="flex w-10 flex-col items-center border-r border-border bg-sidebar py-3 screen-only">
        <Button
          variant="ghost"
          className="h-auto w-8 flex-col gap-1 px-0 py-1.5"
          onClick={onToggleCollapse}
          aria-label="Show voices"
          title="Show voices"
        >
          <ListMusic className="h-4 w-4 text-muted-foreground" />
          <svg className="rotate-180" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M10 4L6 8L10 12" />
          </svg>
        </Button>
        <div className="mt-4 flex flex-col gap-2">
          {parts.map((part) => (
            <button
              key={part.id}
              onClick={() => onVoiceSelect(part.id)}
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-md text-xs font-semibold transition-colors",
                activePartId === part.id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary"
              )}
              style={{
                borderLeft: activePartId === part.id ? `3px solid ${part.color}` : undefined,
              }}
            >
              {part.name.charAt(0)}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="flex w-48 flex-col border-r border-border bg-sidebar panel-transition">
      {/* Header */}
      <div className="flex h-10 items-center justify-between border-b border-sidebar-border px-3">
        <div className="flex items-center gap-2">
          <ListMusic className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Voices
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onToggleCollapse}
          aria-label="Hide voices"
          title="Hide voices"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M10 4L6 8L10 12" />
          </svg>
        </Button>
      </div>

      {/* Part List */}
      <div
        className="flex-1 overflow-y-auto p-2"
        onDragLeave={(e) => {
          // Only clear when the pointer actually leaves the list (not just moving
          // between child rows, which also fire dragleave).
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOverIndex(null)
        }}
        onDrop={() => setDraggingPartId(null)}
      >
        <div className="flex flex-col gap-1">
          {parts.map((part, index) => (
            <div key={part.id} className="flex flex-col">
            {dragOverIndex === index && draggingPartId && draggingPartId !== part.id && (
              <div className="mx-2 h-0.5 rounded bg-primary" />
            )}
            <div
              draggable
              onDragStart={(e) => {
                setDraggingPartId(part.id)
                e.dataTransfer.effectAllowed = "move"
              }}
              onDragOver={(e) => {
                if (!draggingPartId) return
                e.preventDefault()
                e.dataTransfer.dropEffect = "move"
                setDragOverIndex(index)
              }}
              onDrop={(e) => {
                e.preventDefault()
                if (draggingPartId && draggingPartId !== part.id) {
                  onVoiceReorder(draggingPartId, index)
                }
                setDraggingPartId(null)
                setDragOverIndex(null)
              }}
              onDragEnd={() => {
                setDraggingPartId(null)
                setDragOverIndex(null)
              }}
              className={cn(
                "group flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors",
                activePartId === part.id
                  ? "bg-sidebar-accent"
                  : "hover:bg-sidebar-accent/50",
                draggingPartId === part.id && "opacity-40"
              )}
              style={{
                borderLeft: `3px solid ${part.color}`,
              }}
            >
              {/* Drag Handle */}
              <GripVertical className="h-3.5 w-3.5 cursor-grab text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 pointer-coarse:opacity-100" />

              {/* Color Swatch / Picker */}
              <input
                type="color"
                value={resolveColorToHex(part.color)}
                onChange={(e) => onVoiceColorChange(part.id, e.target.value)}
                title="Change voice color"
                className="h-4 w-4 shrink-0 cursor-pointer rounded-sm border border-border bg-transparent p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-0"
              />

              {/* Part Name */}
              {editingPartId === part.id ? (
                <input
                  type="text"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onBlur={handleFinishEdit}
                  onKeyDown={(e) => e.key === "Enter" && handleFinishEdit()}
                  className="h-6 flex-1 rounded bg-input px-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                  autoFocus
                />
              ) : (
                <button
                  onClick={() => onVoiceSelect(part.id)}
                  onDoubleClick={() => handleStartEdit(part)}
                  className="flex-1 text-left text-sm font-medium"
                >
                  {part.name}
                </button>
              )}

              {/* Visibility Toggle */}
              <button
                onClick={() => onVoiceToggleVisibility(part.id)}
                className="p-0.5 text-muted-foreground transition-colors hover:text-foreground"
              >
                {part.visible ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                )}
              </button>

              {/* More Options */}
              <TapDropdownMenu
                trigger={
                  <button className="p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 pointer-coarse:opacity-100">
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                }
              >
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onClick={() => handleStartEdit(part)}>
                    <Settings2 className="mr-2 h-4 w-4" />
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuCheckboxItem
                    checked={!!part.hideEmptyVerses}
                    onCheckedChange={() => onToggleHideEmptyVerses(part.id)}
                  >
                    Hide empty verses per row
                  </DropdownMenuCheckboxItem>
                  {/* Always enabled — no availability guard, same as the eye icon. */}
                  <DropdownMenuCheckboxItem
                    checked={part.hideWhenEmpty}
                    onCheckedChange={() => onToggleHideWhenEmpty(part.id)}
                  >
                    Hide part when empty in row
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => onExtractDivisi(part.id)}>
                    <Split className="mr-2 h-4 w-4" />
                    Extract divisi…
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => onVoiceRemove(part.id)}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Remove
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </TapDropdownMenu>
            </div>

            {activePartId === part.id && (
              <div className="ml-5 mt-1 flex flex-col gap-1 border-l border-sidebar-border pl-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Lyrics
                </span>
                {part.lyricLines.length === 0 ? (
                  <span className="text-xs text-muted-foreground">No verses yet</span>
                ) : (
                  part.lyricLines.map((line, vi) => (
                    <div key={line.verseNumber} className="group/verse flex items-center gap-1">
                      <button
                        onClick={() => onVerseSelect(part.id, vi)}
                        className={cn(
                          "flex-1 rounded px-1.5 py-0.5 text-left text-xs transition-colors",
                          activeLyricLine === vi
                            ? "bg-primary/15 font-medium text-foreground"
                            : "text-muted-foreground hover:bg-sidebar-accent/50"
                        )}
                      >
                        Verse {line.verseNumber}
                      </button>
                      <button
                        onClick={() => onVerseMove(part.id, vi, vi - 1)}
                        disabled={vi === 0}
                        className="p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover/verse:opacity-100 pointer-coarse:opacity-100 disabled:pointer-events-none disabled:opacity-0"
                        title="Move verse up"
                      >
                        <ChevronUp className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => onVerseMove(part.id, vi, vi + 1)}
                        disabled={vi === part.lyricLines.length - 1}
                        className="p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover/verse:opacity-100 pointer-coarse:opacity-100 disabled:pointer-events-none disabled:opacity-0"
                        title="Move verse down"
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => onVerseRemove(part.id, vi)}
                        className="p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover/verse:opacity-100 pointer-coarse:opacity-100"
                        title="Remove verse"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))
                )}
                <button
                  onClick={() => onVerseAdd(part.id)}
                  className="flex items-center gap-1 rounded px-1.5 py-0.5 text-left text-xs text-muted-foreground transition-colors hover:bg-sidebar-accent/50 hover:text-foreground"
                >
                  <Plus className="h-3 w-3" />
                  Add verse
                </button>
              </div>
            )}
            </div>
          ))}
        </div>
      </div>

      {/* Add Part Button */}
      <div className="border-t border-sidebar-border p-2">
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-2 text-muted-foreground hover:text-foreground"
          onClick={onVoiceAdd}
        >
          <Plus className="h-4 w-4" />
          Add voice
        </Button>
      </div>
    </div>
  )
}
