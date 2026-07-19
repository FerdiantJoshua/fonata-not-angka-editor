"use client"

import { cn } from "@/lib/utils"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Separator } from "@/components/ui/separator"
import type { Duration, Accidental, ArticulationMark, AnnotationType, DynamicValue } from "@/src/model"

interface ModeDisplay {
  text: string
  dotCssClass: string
}

interface ToolbarProps {
  activeDuration: Duration
  onDurationChange: (duration: Duration) => void
  onDot: () => void
  onTie: () => void
  tieActive: boolean
  activeAccidental: Accidental | null
  onAccidentalChange: (accidental: Accidental | null) => void
  octaveShift: number
  onOctaveUp: () => void
  onOctaveDown: () => void
  activeArticulations: ArticulationMark[]
  onArticulationToggle: (mark: ArticulationMark) => void
  onSlurToggle: () => void
  isSlurActive: boolean
  editorMode: string
  onPlaceDynamic: (value: DynamicValue) => void
  onAddTextAnnotation: (type: AnnotationType, value: string) => void
  collapseState: "collapse" | "expand" | "disabled"
  onCollapseToggle: () => void
}

const DYNAMIC_VALUES: DynamicValue[] = ["pp", "p", "mp", "mf", "f", "ff", "sfz"]

const EDITOR_MODE_TO_DISPLAY: Record<string, ModeDisplay> = {
  select: {text: "Selection Mode", dotCssClass: "bg-green-500"},
  input: {text: "Input Mode", dotCssClass: "bg-yellow-500"},
  lyrics: {text: "Lyric Mode", dotCssClass: "bg-purple-500"},
  annotation: {text: "Annotation Mode", dotCssClass: "bg-blue-500"},
}

interface ToolbarButtonProps {
  children: React.ReactNode
  active?: boolean
  disabled?: boolean
  onClick: () => void
  tooltip: string
  shortcut?: string
  className?: string
}

function ToolbarButton({
  children,
  active,
  disabled,
  onClick,
  tooltip,
  shortcut,
  className,
}: ToolbarButtonProps) {
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={onClick}
            disabled={disabled}
            className={cn(
              "toolbar-btn h-8 w-8 text-sm font-medium",
              active && "active",
              disabled && "opacity-40 pointer-events-none",
              className
            )}
          >
            {children}
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="flex items-center gap-2">
          <span>{tooltip}</span>
          {shortcut && <kbd className="kbd">{shortcut}</kbd>}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

export function Toolbar({
  activeDuration,
  onDurationChange,
  onDot,
  onTie,
  tieActive,
  activeAccidental,
  onAccidentalChange,
  octaveShift,
  onOctaveUp,
  onOctaveDown,
  activeArticulations,
  onArticulationToggle,
  onSlurToggle,
  isSlurActive,
  editorMode,
  onPlaceDynamic,
  onAddTextAnnotation,
  collapseState,
  onCollapseToggle,
}: ToolbarProps) {
  const durations: { value: Duration; label: string; tooltip: string; shortcut: string }[] = [
    { value: "whole",        label: "𝅝",    tooltip: "Whole note (1)",       shortcut: "Shift+1" },
    { value: "half",         label: "𝅗𝅥",   tooltip: "Half note (1/2)",      shortcut: "Shift+2" },
    { value: "quarter",      label: "♩",    tooltip: "Quarter note (1/4)",   shortcut: "Shift+3" },
    { value: "eighth",       label: "♪",    tooltip: "Eighth note (1/8)",    shortcut: "Shift+4" },
    { value: "sixteenth",    label: "♬",    tooltip: "Sixteenth note (1/16)", shortcut: "Shift+5" },
    { value: "thirtysecond", label: "𝅘𝅥𝅰",  tooltip: "32nd note (1/32)",     shortcut: "Shift+6" },
  ]

  return (
    <div className="flex h-11 items-center gap-1 border-b border-border bg-[var(--toolbar-bg)] px-3">
      {/* Duration Section */}
      <div className="flex items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        {durations.map(({ value, label, tooltip, shortcut }) => (
          <ToolbarButton
            key={value}
            active={activeDuration === value}
            onClick={() => onDurationChange(value)}
            tooltip={tooltip}
            shortcut={shortcut}
          >
            {label}
          </ToolbarButton>
        ))}
      </div>

      {/* Dot & Tie */}
      <div className="flex items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        <ToolbarButton
          onClick={onDot}
          tooltip="Dotted"
          shortcut="."
        >
          •
        </ToolbarButton>
        <ToolbarButton
          active={tieActive}
          onClick={onTie}
          tooltip="Tie"
          shortcut="-"
        >
          ⌢
        </ToolbarButton>
      </div>

      <Separator orientation="vertical" className="mx-2 h-6" />

      {/* Octave Controls */}
      <div className="flex items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        <ToolbarButton
          onClick={onOctaveUp}
          tooltip="Octave up"
          shortcut="Ctrl+↑"
          active={octaveShift > 0}
        >
          <span className="flex flex-col items-center leading-none">
            <span className="text-[8px]">•</span>
            <span className="text-xs">↑</span>
          </span>
        </ToolbarButton>
        <ToolbarButton
          onClick={onOctaveDown}
          tooltip="Octave down"
          shortcut="Ctrl+↓"
          active={octaveShift < 0}
        >
          <span className="flex flex-col items-center leading-none">
            <span className="text-xs">↓</span>
            <span className="text-[8px]">•</span>
          </span>
        </ToolbarButton>
      </div>

      {/* Accidentals */}
      <div className="flex items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        <ToolbarButton
          active={activeAccidental === "sharp"}
          onClick={() => onAccidentalChange(activeAccidental === "sharp" ? null : "sharp")}
          tooltip="Sharp"
          shortcut="Shift+S"
        >
          #
        </ToolbarButton>
        <ToolbarButton
          active={activeAccidental === "flat"}
          onClick={() => onAccidentalChange(activeAccidental === "flat" ? null : "flat")}
          tooltip="Flat"
          shortcut="Shift+F"
        >
          b
        </ToolbarButton>
        <ToolbarButton
          active={activeAccidental === "natural"}
          onClick={() => onAccidentalChange(activeAccidental === "natural" ? null : "natural")}
          tooltip="Natural"
          shortcut="N"
        >
          ♮
        </ToolbarButton>
      </div>

      <Separator orientation="vertical" className="mx-2 h-6" />

      {/* Articulations */}
      <div className="flex items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
        <ToolbarButton
          active={activeArticulations.includes("accent")}
          onClick={() => onArticulationToggle("accent")}
          tooltip="Accent"
          shortcut="Shift+A"
        >
          {">"}
        </ToolbarButton>
        <ToolbarButton
          active={activeArticulations.includes("staccato")}
          onClick={() => onArticulationToggle("staccato")}
          tooltip="Staccato"
          shortcut="Shift+D"
        >
          ·
        </ToolbarButton>
        <ToolbarButton
          active={activeArticulations.includes("fermata")}
          onClick={() => onArticulationToggle("fermata")}
          tooltip="Fermata"
          shortcut="Shift+E"
        >
          𝄐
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
      <div className="flex items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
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
      <div className="flex items-center gap-0.5 rounded-md bg-secondary/50 p-0.5">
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

      {/* Input Mode Indicator */}
      <div className="ml-auto flex items-center gap-2">
        <div className="flex items-center gap-1.5 rounded-md bg-secondary/80 px-2 py-1">
          <div className={cn("h-2 w-2 rounded-full", EDITOR_MODE_TO_DISPLAY[editorMode].dotCssClass)} />
          <span className="text-xs font-medium text-muted-foreground">
            {EDITOR_MODE_TO_DISPLAY[editorMode].text}
          </span>
        </div>
      </div>
    </div>
  )
}
