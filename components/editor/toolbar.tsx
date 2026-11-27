"use client"

import { cn } from "@/lib/utils"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Separator } from "@/components/ui/separator"
import { DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { TapDropdownMenu } from "@/components/editor/tap-dropdown-menu"
import type { Duration, Accidental, ArticulationMark, AnnotationType, DynamicValue } from "@/src/model"
import type { EditorMode } from "@/src/model/mutations"
import { shortcutLabel } from "@/src/lib/platform"
import { DurationIcon, FermataIcon } from "@/components/editor/music-icons"

interface ModeDisplay {
  text: string
  dotCssClass: string
}

// The cursor note's own properties — the toolbar is a note inspector in select mode and
// a mutation target (for everything but duration) in input mode. null = no note/rest
// under the cursor (nothing selected).
export interface ToolbarNoteState {
  type: "note" | "rest" | "dot" | null
  duration: Duration
  octave: number
  accidental: Accidental | null
  articulations: ArticulationMark[]
  tied: boolean
  voiceLine: number        // cursor's voice line (1 = the note's own pitch)
  voiceLineCount: number   // lines the note has now (1 = unsplit)
}

interface ToolbarProps {
  activeDuration: Duration               // input-mode deferred duration (unchanged meaning)
  onDurationChange: (duration: Duration) => void
  noteState: ToolbarNoteState | null     // cursor note's own state; drives select-mode display + rest/dot disabling in both modes
  onVoiceLineSelect: (line: number) => void
  onAccidentalToggle: (accidental: Accidental) => void
  onOctaveUp: () => void
  onOctaveDown: () => void
  onArticulationToggle: (mark: ArticulationMark) => void
  onTieToggle: () => void
  onSlurToggle: () => void
  isSlurActive: boolean
  editorMode: string
  onModeChange: (mode: EditorMode) => void   // same path as the keyboard's mode entry (enterMode)
  onPlaceDynamic: (value: DynamicValue) => void
  onAddHairpin: () => void
  onAddTextAnnotation: (type: AnnotationType, value: string) => void
  onAddRehearsalMark: () => void   // adds a mark at the annotation cursor's measure, or selects the one already there
  collapseState: "collapse" | "expand" | "disabled"
  onCollapseToggle: () => void
  voltaState: "add" | "remove" | "disabled"
  onVoltaToggle: () => void
}

const DYNAMIC_VALUES: DynamicValue[] = ["pp", "p", "mp", "mf", "f", "ff", "sfz"]

const EDITOR_MODE_TO_DISPLAY: Record<EditorMode, ModeDisplay> = {
  select: {text: "Select", dotCssClass: "bg-green-500"},
  input: {text: "Input", dotCssClass: "bg-yellow-500"},
  annotation: {text: "Annotation", dotCssClass: "bg-blue-500"},
  lyrics: {text: "Lyrics", dotCssClass: "bg-purple-500"},
  chord: {text: "Chord", dotCssClass: "bg-pink-500"},
}

// Button order and the keyboard entry each one mirrors.
const MODE_BUTTONS: { mode: EditorMode; tooltip: string; shortcut: string }[] = [
  { mode: "select", tooltip: "Selection mode", shortcut: "Ctrl+Alt+S" },
  { mode: "input", tooltip: "Note input mode", shortcut: "Ctrl+Alt+I" },
  { mode: "annotation", tooltip: "Annotation mode", shortcut: "Ctrl+Alt+K" },
  { mode: "lyrics", tooltip: "Lyrics mode", shortcut: "Ctrl+Alt+L" },
  { mode: "chord", tooltip: "Chord mode", shortcut: "Ctrl+Alt+C" },
]

interface ToolbarButtonProps {
  children: React.ReactNode
  active?: boolean
  disabled?: boolean
  onClick: () => void
  tooltip: string
  shortcut?: string
  className?: string
  pressed?: boolean   // aria-pressed, for toggle-style buttons
  keepFocus?: boolean // mousedown does not steal focus from the score
}

function ToolbarButton({
  children,
  active,
  disabled,
  onClick,
  tooltip,
  shortcut,
  className,
  pressed,
  keepFocus,
}: ToolbarButtonProps) {
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={onClick}
            onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined}
            aria-pressed={pressed}
            disabled={disabled}
            className={cn(
              "toolbar-btn h-8 w-8 text-sm font-medium",
              active && "active",
              disabled && "opacity-60 pointer-events-none",
              className
            )}
          >
            {children}
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="flex items-center gap-2">
          <span>{tooltip}</span>
          {shortcut && <kbd className="kbd">{shortcutLabel(shortcut)}</kbd>}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

export function Toolbar({
  activeDuration,
  onDurationChange,
  noteState,
  onVoiceLineSelect,
  onAccidentalToggle,
  onOctaveUp,
  onOctaveDown,
  onArticulationToggle,
  onTieToggle,
  onSlurToggle,
  isSlurActive,
  editorMode,
  onModeChange,
  onPlaceDynamic,
  onAddHairpin,
  onAddTextAnnotation,
  onAddRehearsalMark,
  collapseState,
  onCollapseToggle,
  voltaState,
  onVoltaToggle,
}: ToolbarProps) {
  const durations: { value: Duration; tooltip: string; shortcut: string }[] = [
    { value: "whole",        tooltip: "Whole note (1)",        shortcut: "Shift+1" },
    { value: "half",         tooltip: "Half note (1/2)",       shortcut: "Shift+2" },
    { value: "quarter",      tooltip: "Quarter note (1/4)",    shortcut: "Shift+3" },
    { value: "eighth",       tooltip: "Eighth note (1/8)",     shortcut: "Shift+4" },
    { value: "sixteenth",    tooltip: "Sixteenth note (1/16)", shortcut: "Shift+5" },
    { value: "thirtysecond", tooltip: "32nd note (1/32)",      shortcut: "Shift+6" },
  ]

  // Select mode: reflects/edits the cursor note's own state, applied immediately.
  // Input mode: duration shows/sets the deferred activeDuration; everything else still
  // reflects/edits the cursor note immediately (identical to the keyboard shortcuts,
  // which already behave this way in input mode) — design D4.
  const isSelectMode = editorMode === "select"
  const activeDurationValue = isSelectMode ? noteState?.duration : activeDuration
  // Pitch-only buttons (accidental/octave/tie/articulation) need an actual note under the
  // cursor — meaningless on a rest or a dot, in either mode (design D4). Duration buttons
  // are only cursor-note-gated in select mode (allowing a rest too — only a dot has no
  // independent duration to re-place, D3); in input mode they always reflect/set the
  // deferred activeDuration regardless of what's under the cursor.
  const pitchDisabled = !noteState || noteState.type !== "note"
  const durationDisabled = isSelectMode && !noteState

  return (
    <div className="editor-toolbar relative flex h-11 items-center gap-1 overflow-x-auto border-b border-border bg-[var(--toolbar-bg)] px-3">
      {/* Duration Section */}
      <div className="flex shrink-0 items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        {durations.map(({ value, tooltip, shortcut }) => (
          <ToolbarButton
            key={value}
            disabled={durationDisabled}
            active={activeDurationValue === value}
            onClick={() => onDurationChange(value)}
            tooltip={tooltip}
            shortcut={shortcut}
          >
            <DurationIcon duration={value} />
          </ToolbarButton>
        ))}
        <ToolbarButton
          disabled={pitchDisabled}
          active={noteState?.tied ?? false}
          onClick={onTieToggle}
          tooltip="Tie to next note"
          shortcut="-"
        >
          {/* Inline SVG, not the U+2322 glyph — Firefox's fallback fonts have no glyph for it and render nothing. */}
          <svg width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            <path d="M2 8 Q8 0 14 8" />
          </svg>
        </ToolbarButton>
      </div>

      <Separator orientation="vertical" className="mx-2 h-6" />

      {/* Octave Controls */}
      <div className="flex shrink-0 items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        <ToolbarButton
          disabled={pitchDisabled}
          onClick={onOctaveUp}
          tooltip="Octave up"
          shortcut="Ctrl+↑"
          active={(noteState?.octave ?? 0) > 0}
        >
          <span className="flex flex-col items-center leading-none">
            <span className="text-[8px]">•</span>
            <span className="text-xs">↑</span>
          </span>
        </ToolbarButton>
        <ToolbarButton
          disabled={pitchDisabled}
          onClick={onOctaveDown}
          tooltip="Octave down"
          shortcut="Ctrl+↓"
          active={(noteState?.octave ?? 0) < 0}
        >
          <span className="flex flex-col items-center leading-none">
            <span className="text-xs">↓</span>
            <span className="text-[8px]">•</span>
          </span>
        </ToolbarButton>
      </div>

      {/* Accidentals */}
      <div className="flex shrink-0 items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        <ToolbarButton
          disabled={pitchDisabled}
          active={noteState?.accidental === "sharp"}
          onClick={() => onAccidentalToggle("sharp")}
          tooltip="Sharp"
          shortcut="Shift+S"
        >
          #
        </ToolbarButton>
        <ToolbarButton
          disabled={pitchDisabled}
          active={noteState?.accidental === "flat"}
          onClick={() => onAccidentalToggle("flat")}
          tooltip="Flat"
          shortcut="Shift+F"
        >
          b
        </ToolbarButton>
        <ToolbarButton
          disabled={pitchDisabled}
          active={noteState?.accidental === "natural"}
          onClick={() => onAccidentalToggle("natural")}
          tooltip="Natural"
          shortcut="N"
        >
          ♮
        </ToolbarButton>
      </div>

      <Separator orientation="vertical" className="mx-2 h-6" />

      {/* Voice line (divisi) */}
      <div className="flex shrink-0 items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        <TapDropdownMenu
          trigger={
            <button
              aria-label="Voice line"
              title={shortcutLabel("Voice line (Alt+↓ / Alt+↑)")}
              disabled={pitchDisabled}
              onMouseDown={(e) => e.preventDefault()}
              className={cn(
                "toolbar-btn h-8 min-w-8 px-1.5 text-sm font-medium",
                (noteState?.voiceLine ?? 1) > 1 && "active",
                pitchDisabled && "opacity-60 pointer-events-none",
              )}
            >
              ≡{noteState?.voiceLine ?? 1}
            </button>
          }
        >
          <DropdownMenuContent align="start">
            {[1, 2, 3].map((line) => {
              const lineCount = noteState?.voiceLineCount ?? 1
              return (
                <DropdownMenuItem
                  key={line}
                  disabled={line > lineCount + 1}
                  onSelect={() => onVoiceLineSelect(line)}
                >
                  {line === 1 ? "Line 1 (main)" : `Line ${line}`}
                  {line === lineCount + 1 ? " (new)" : ""}
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuContent>
        </TapDropdownMenu>
      </div>

      <Separator orientation="vertical" className="mx-2 h-6" />

      {/* Articulations */}
      <div className="flex shrink-0 items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        <ToolbarButton
          disabled={pitchDisabled}
          active={noteState?.articulations.includes("accent") ?? false}
          onClick={() => onArticulationToggle("accent")}
          tooltip="Accent"
          shortcut="Shift+A"
        >
          {">"}
        </ToolbarButton>
        <ToolbarButton
          disabled={pitchDisabled}
          active={noteState?.articulations.includes("staccato") ?? false}
          onClick={() => onArticulationToggle("staccato")}
          tooltip="Staccato"
          shortcut="Shift+D"
        >
          ·
        </ToolbarButton>
        <ToolbarButton
          disabled={pitchDisabled}
          active={noteState?.articulations.includes("tenuto") ?? false}
          onClick={() => onArticulationToggle("tenuto")}
          tooltip="Tenuto"
          shortcut="Shift+T"
        >
          –
        </ToolbarButton>
        <ToolbarButton
          disabled={pitchDisabled}
          active={noteState?.articulations.includes("fermata") ?? false}
          onClick={() => onArticulationToggle("fermata")}
          tooltip="Fermata"
          shortcut="Shift+E"
        >
          <FermataIcon />
        </ToolbarButton>
      </div>

      <Separator orientation="vertical" className="mx-2 h-6" />

      {/* Slur */}
      <ToolbarButton
        active={isSlurActive}
        onClick={onSlurToggle}
        tooltip="Slur (select notes first)"
        shortcut="Ctrl+Shift+S"
        className="rounded-md bg-secondary/50"
      >
        <svg width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M2 8 C6 2, 10 2, 14 8" strokeLinecap="round" />
        </svg>
      </ToolbarButton>

      <Separator orientation="vertical" className="mx-2 h-6" />

      {/* Annotations — dynamics palette + text group (active in annotation mode) */}
      <div className="flex shrink-0 items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        {DYNAMIC_VALUES.map((value) => (
          <ToolbarButton
            key={value}
            disabled={editorMode!="annotation"}
            onClick={() => onPlaceDynamic(value)}
            tooltip={`Dynamic ${value}`}
            className="font-serif italic"
          >
            {value}
          </ToolbarButton>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        <ToolbarButton
          disabled={editorMode!="annotation"}
          onClick={onAddHairpin}
          tooltip="Hairpin (crescendo) over the selected range"
          shortcut="Ctrl+Shift+H"
        >
          <svg width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M2 5 L14 1 M2 5 L14 9" strokeLinecap="round" />
          </svg>
        </ToolbarButton>
      </div>
      <div className="flex shrink-0 items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        <ToolbarButton
          disabled={editorMode!="annotation"}
          onClick={() => onAddTextAnnotation("text", "cresc.")}
          tooltip="Text annotation (edit in panel)"
        >
          T
        </ToolbarButton>
        <ToolbarButton
          disabled={editorMode!="annotation"}
          onClick={() => onAddTextAnnotation("modulationCue", "[1=7]")}
          tooltip="Modulation cue"
          className="text-xs"
        >
          [ ]
        </ToolbarButton>
        <ToolbarButton
          disabled={editorMode!="annotation"}
          onClick={() => onAddTextAnnotation("tempoChange", "120")}
          tooltip="Tempo change (♩=)"
        >
          ♩=
        </ToolbarButton>
        <ToolbarButton
          disabled={editorMode!="annotation"}
          onClick={onAddRehearsalMark}
          tooltip="Rehearsal mark at this measure (edit in panel)"
        >
          <span className="rounded-[2px] border border-current px-1 text-xs font-bold leading-4">A</span>
        </ToolbarButton>
      </div>

      <Separator orientation="vertical" className="mx-2 h-6" />

      {/* Multi-rest collapse/expand */}
      <ToolbarButton
        active={collapseState === "expand"}
        disabled={collapseState === "disabled"}
        onClick={onCollapseToggle}
        tooltip={collapseState === "expand" ? "Expand multi-rest block" : "Collapse selected rest-only measures"}
        shortcut="Ctrl+Shift+M"
      >
        {collapseState === "expand" ? "⊟" : "⊞"}
      </ToolbarButton>

      {/* Volta (1st/2nd ending) toggle */}
      <ToolbarButton
        active={voltaState === "remove"}
        disabled={voltaState === "disabled"}
        onClick={onVoltaToggle}
        tooltip={voltaState === "remove" ? "Remove volta" : "Add volta over selection"}
        shortcut="Ctrl+Shift+B"
      >
        1./2.
      </ToolbarButton>

      {/* Mode buttons — each does exactly what its keyboard entry does */}
      <div className="ml-auto flex shrink-0 items-center gap-1" role="group" aria-label="Editor mode">
        {MODE_BUTTONS.map(({ mode, tooltip, shortcut }) => (
          <ToolbarButton
            key={mode}
            active={editorMode === mode}
            pressed={editorMode === mode}
            keepFocus
            onClick={() => onModeChange(mode)}
            tooltip={tooltip}
            shortcut={shortcut}
            className="w-auto gap-1.5 px-2 text-xs"
          >
            <span className={cn("inline-block h-2 w-2 rounded-full", EDITOR_MODE_TO_DISPLAY[mode].dotCssClass)} />
            {EDITOR_MODE_TO_DISPLAY[mode].text}
          </ToolbarButton>
        ))}
      </div>
    </div>
  )
}
