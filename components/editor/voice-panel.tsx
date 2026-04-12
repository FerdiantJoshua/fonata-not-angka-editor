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
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

interface Voice {
  id: string
  name: string
  visible: boolean
  color: string
}

interface VoicePanelProps {
  voices: Voice[]
  activeVoiceId: string
  onVoiceSelect: (id: string) => void
  onVoiceToggleVisibility: (id: string) => void
  onVoiceAdd: () => void
  onVoiceRemove: (id: string) => void
  onVoiceRename: (id: string, name: string) => void
  onVoiceReorder: (fromIndex: number, toIndex: number) => void
  isCollapsed: boolean
  onToggleCollapse: () => void
}

const voiceColorMap: Record<string, string> = {
  S: "var(--voice-soprano)",
  A: "var(--voice-alto)",
  T: "var(--voice-tenor)",
  B: "var(--voice-bass)",
}

export function VoicePanel({
  voices,
  activeVoiceId,
  onVoiceSelect,
  onVoiceToggleVisibility,
  onVoiceAdd,
  onVoiceRemove,
  onVoiceRename,
  isCollapsed,
  onToggleCollapse,
}: VoicePanelProps) {
  const [editingVoiceId, setEditingVoiceId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState("")

  const handleStartEdit = (voice: Voice) => {
    setEditingVoiceId(voice.id)
    setEditValue(voice.name)
  }

  const handleFinishEdit = () => {
    if (editingVoiceId && editValue.trim()) {
      onVoiceRename(editingVoiceId, editValue.trim())
    }
    setEditingVoiceId(null)
    setEditValue("")
  }

  if (isCollapsed) {
    return (
      <div className="flex w-10 flex-col items-center border-r border-border bg-sidebar py-3">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rotate-180"
          onClick={onToggleCollapse}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M10 4L6 8L10 12" />
          </svg>
        </Button>
        <div className="mt-4 flex flex-col gap-2">
          {voices.map((voice) => (
            <button
              key={voice.id}
              onClick={() => onVoiceSelect(voice.id)}
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-md text-xs font-semibold transition-colors",
                activeVoiceId === voice.id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-secondary"
              )}
              style={{
                borderLeft: activeVoiceId === voice.id ? `3px solid ${voiceColorMap[voice.name] || "var(--primary)"}` : undefined,
              }}
            >
              {voice.name.charAt(0)}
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
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Voices
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onToggleCollapse}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M10 4L6 8L10 12" />
          </svg>
        </Button>
      </div>

      {/* Voice List */}
      <div className="flex-1 overflow-y-auto p-2">
        <div className="flex flex-col gap-1">
          {voices.map((voice, index) => (
            <div
              key={voice.id}
              className={cn(
                "group flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors",
                activeVoiceId === voice.id
                  ? "bg-sidebar-accent"
                  : "hover:bg-sidebar-accent/50"
              )}
              style={{
                borderLeft: `3px solid ${voiceColorMap[voice.name] || "var(--primary)"}`,
              }}
            >
              {/* Drag Handle */}
              <GripVertical className="h-3.5 w-3.5 cursor-grab text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />

              {/* Voice Name */}
              {editingVoiceId === voice.id ? (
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
                  onClick={() => onVoiceSelect(voice.id)}
                  onDoubleClick={() => handleStartEdit(voice)}
                  className="flex-1 text-left text-sm font-medium"
                >
                  {voice.name}
                </button>
              )}

              {/* Visibility Toggle */}
              <button
                onClick={() => onVoiceToggleVisibility(voice.id)}
                className="p-0.5 text-muted-foreground transition-colors hover:text-foreground"
              >
                {voice.visible ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 opacity-50" />
                )}
              </button>

              {/* More Options */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100">
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  <DropdownMenuItem onClick={() => handleStartEdit(voice)}>
                    <Settings2 className="mr-2 h-4 w-4" />
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => onVoiceRemove(voice.id)}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Remove
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))}
        </div>
      </div>

      {/* Add Voice Button */}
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
