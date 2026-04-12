"use client"

import { cn } from "@/lib/utils"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Separator } from "@/components/ui/separator"

type Duration = "whole" | "half" | "quarter" | "eighth" | "sixteenth" | "thirtysecond"
type Accidental = "sharp" | "flat" | "natural" | null
type ArticulationMark = "accent" | "staccato" | "fermata"

interface ToolbarProps {
  activeDuration: Duration
  onDurationChange: (duration: Duration) => void
  isDotted: boolean
  onDottedToggle: () => void
  isTied: boolean
  onTiedToggle: () => void
  activeAccidental: Accidental
  onAccidentalChange: (accidental: Accidental) => void
  octaveShift: number
  onOctaveUp: () => void
  onOctaveDown: () => void
  activeArticulations: ArticulationMark[]
  onArticulationToggle: (mark: ArticulationMark) => void
  onSlurToggle: () => void
  isSlurActive: boolean
}

interface ToolbarButtonProps {
  children: React.ReactNode
  active?: boolean
  onClick: () => void
  tooltip: string
  shortcut?: string
  className?: string
}

function ToolbarButton({
  children,
  active,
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
            className={cn(
              "toolbar-btn h-8 w-8 text-sm font-medium",
              active && "active",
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
  isDotted,
  onDottedToggle,
  isTied,
  onTiedToggle,
  activeAccidental,
  onAccidentalChange,
  octaveShift,
  onOctaveUp,
  onOctaveDown,
  activeArticulations,
  onArticulationToggle,
  onSlurToggle,
  isSlurActive,
}: ToolbarProps) {
  const durations: { value: Duration; label: string; tooltip: string; shortcut: string }[] = [
    { value: "whole", label: "𝅝", tooltip: "Whole note (1)", shortcut: "1" },
    { value: "half", label: "𝅗𝅥", tooltip: "Half note (1/2)", shortcut: "2" },
    { value: "quarter", label: "♩", tooltip: "Quarter note (1/4)", shortcut: "4" },
    { value: "eighth", label: "♪", tooltip: "Eighth note (1/8)", shortcut: "8" },
    { value: "sixteenth", label: "♬", tooltip: "Sixteenth note (1/16)", shortcut: "6" },
    { value: "thirtysecond", label: "𝅘𝅥𝅰", tooltip: "32nd note (1/32)", shortcut: "3" },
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
          active={isDotted}
          onClick={onDottedToggle}
          tooltip="Dotted"
          shortcut="."
        >
          •
        </ToolbarButton>
        <ToolbarButton
          active={isTied}
          onClick={onTiedToggle}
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
          shortcut="Shift+↑"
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
          shortcut="Shift+↓"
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

      {/* Input Mode Indicator */}
      <div className="ml-auto flex items-center gap-2">
        <div className="flex items-center gap-1.5 rounded-md bg-secondary/80 px-2 py-1">
          <div className="h-2 w-2 rounded-full bg-green-500" />
          <span className="text-xs font-medium text-muted-foreground">Input Mode</span>
        </div>
      </div>
    </div>
  )
}
