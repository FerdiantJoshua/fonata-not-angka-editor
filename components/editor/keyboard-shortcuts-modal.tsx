"use client"

import { useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"
import type { EditorState } from "@/src/store/useEditorStore"
import { keyTokenLabel, shortcutLabel } from "@/src/lib/platform"

interface KeyboardShortcutsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenQuickGuide: () => void   // task-first help lives in its own dialog (quick-guide-dialog.tsx)
}

export type EditorMode = EditorState["mode"]

interface ShortcutGroup {
  title: string
  shortcuts: { keys: string[]; description: string }[]
  // Typed text, not key bindings (cue syntax). Drawn under the group's rows.
  typedText?: { title: string; note: string; examples: { keys: string[]; description: string }[] }
}

export const MODE_LABELS: Record<EditorMode, string> = { select: "Select", input: "Input", lyrics: "Lyrics", annotation: "Annotation", chord: "Chord" }

// Same colours as the toolbar's mode buttons (green / yellow / blue / purple / pink), so a chip matches the button at a glance.
// Section boxes avoid them: Essentials is cyan, Modes is neutral.
export const MODE_COLORS: Record<EditorMode, { chip: string; text: string; border: string }> = {
  select: { chip: "border-green-500/50 bg-green-500/15 text-green-300", text: "text-green-300", border: "border-l-green-500" },
  input: { chip: "border-yellow-500/50 bg-yellow-500/15 text-yellow-300", text: "text-yellow-300", border: "border-l-yellow-500" },
  lyrics: { chip: "border-purple-500/50 bg-purple-500/15 text-purple-300", text: "text-purple-300", border: "border-l-purple-500" },
  annotation: { chip: "border-blue-500/50 bg-blue-500/15 text-blue-300", text: "text-blue-300", border: "border-l-blue-500" },
  chord: { chip: "border-pink-500/50 bg-pink-500/15 text-pink-300", text: "text-pink-300", border: "border-l-pink-500" },
}

// One row per editor mode in the Modes section. Enter keys live ONLY here (plus Essentials).
interface ModeRow {
  mode: EditorMode
  purpose: string
  enterKeys: string[][]
  leaveKeys?: string[][] // keys that leave the mode, when the mode has its own
  sectionTitle: string   // section to read for this mode's keys
}

const modeRows: ModeRow[] = [
  { mode: "select", purpose: "Pick notes and ranges, then edit them", enterKeys: [["Ctrl", "Alt", "S"]], sectionTitle: "Moving & selecting" },
  { mode: "input", purpose: "Type notes, rests and durations", enterKeys: [["Enter"], ["Ctrl", "Alt", "I"]], sectionTitle: "Writing notes" },
  { mode: "lyrics", purpose: "Type syllables under the notes", enterKeys: [["Ctrl", "Alt", "L"]], sectionTitle: "Lyrics" },
  { mode: "annotation", purpose: "Place dynamics, text, hairpins and other marks", enterKeys: [["Ctrl", "Alt", "K"]], sectionTitle: "Marks" },
  { mode: "chord", purpose: "Type chord names above the notes", enterKeys: [["Ctrl", "Alt", "C"]], sectionTitle: "Chords" },
]

const shortcutGroups: ShortcutGroup[] = [
  {
    title: "Pitch Entry",
    shortcuts: [
      { keys: ["1 – 7"], description: "Enter note (scale degree)" },
      { keys: ["0"], description: "Enter rest" },
      { keys: ["Ctrl", "↑"], description: "Raise octave (dot above). With 2+ notes selected, raises the whole range" },
      { keys: ["Ctrl", "↓"], description: "Lower octave (dot below). With 2+ notes selected, lowers the whole range" },
      { keys: ["Shift", "S"], description: "Toggle sharp" },
      { keys: ["Shift", "F"], description: "Toggle flat" },
      { keys: ["/"], description: "Toggle sharp (alias)" },
      { keys: ["\\"], description: "Toggle flat (alias)" },
      { keys: ["N"], description: "Toggle natural" },
      { keys: ["Alt", "↓"], description: "Voice line down (split pitch; next empty line adds one, max 3)" },
      { keys: ["Alt", "↑"], description: "Voice line up" },
      { keys: ["1", "–", "7"], description: "On line 2–3: set that split pitch in place (no advance). Octave, accidental keys and Delete act on that line too" },
    ],
  },
  {
    title: "Duration",
    shortcuts: [
      { keys: ["Shift", "1"], description: "Whole note" },
      { keys: ["Shift", "2"], description: "Half note" },
      { keys: ["Shift", "3"], description: "Quarter note" },
      { keys: ["Shift", "4"], description: "Eighth note" },
      { keys: ["Shift", "5"], description: "Sixteenth note" },
      { keys: ["Shift", "6"], description: "32nd note" },
      { keys: ["."], description: "Insert a dot (sustain) note after the cursor" },
      { keys: ["-"], description: "Toggle tie" },
    ],
  },
  {
    title: "Articulation",
    shortcuts: [
      { keys: ["Shift", "A"], description: "Toggle accent" },
      { keys: ["Shift", "D"], description: "Toggle staccato" },
      { keys: ["Shift", "T"], description: "Toggle tenuto" },
      { keys: ["Shift", "E"], description: "Toggle fermata" },
    ],
  },
  {
    title: "Tuplets",
    shortcuts: [
      { keys: ["Alt", "2"], description: "Apply/remove duplet on selection" },
      { keys: ["Alt", "3"], description: "Apply/remove triplet on selection" },
      { keys: ["Alt", "4"], description: "Apply/remove quadruplet on selection" },
      { keys: ["Alt", "5"], description: "Apply/remove quintuplet on selection" },
      { keys: ["Alt", "6"], description: "Apply/remove sextuplet on selection" },
      { keys: ["Alt", "7"], description: "Apply/remove septuplet on selection" },
    ],
  },
  {
    title: "Slur",
    shortcuts: [
      { keys: ["Ctrl", "Shift", "S"], description: "Apply/remove slur on selection" },
      { keys: ["x"], description: "Flip selected slur's direction (above/below)" },
      { keys: ["Delete"], description: "Remove the selected slur" },
    ],
  },
  {
    title: "Repeats & Voltas",
    shortcuts: [
      { keys: ["Ctrl", "Shift", "B"], description: "Add/remove a volta (1st/2nd ending)" },
    ],
  },
  {
    title: "Annotations",
    shortcuts: [
      { keys: ["Ctrl", "Shift", "H"], description: "Add a crescendo hairpin over the selection" },
      { keys: ["Alt", "↑", "↓"], description: "Cycle co-located (stacked) annotations" },
      { keys: ["←", "→"], description: "Move the annotation cursor to the previous/next slot (annotation mode)" },
      { keys: ["↑", "↓"], description: "Move between bands: the all-parts band and each part's band (annotation mode)" },
      { keys: ["Delete"], description: "Remove the selected annotation (annotation mode)" },
    ],
    typedText: {
      title: "Modulation cue text",
      note: "Typed into a modulation cue's text, not key bindings. A numeral 1–7 takes the marks.",
      examples: [
        { keys: ["5/"], description: "Sharp stroke through the 5" },
        { keys: ["5\\"], description: "Flat stroke through the 5" },
        { keys: ["5."], description: "Dot above the 5 (5.. for two)" },
        { keys: [".5"], description: "Dot below the 5 (..5 for two)" },
      ],
    },
  },
  {
    title: "Measure & Score",
    shortcuts: [
      { keys: ["Ctrl", "K"], description: "Open key-change dialog at the cursor measure" },
      { keys: ["Ctrl", "Shift", "K"], description: "Open time-signature-change dialog at the cursor measure" },
      { keys: ["Ctrl", "Shift", "M"], description: "Collapse/expand a rest-only multi-measure block" },
    ],
  },
  {
    title: "Navigation",
    shortcuts: [
      { keys: ["←", "→"], description: "Move cursor left/right" },
      { keys: ["↑", "↓"], description: "Move to voice above/below" },
      { keys: ["Tab"], description: "Next measure" },
      { keys: ["Shift", "Tab"], description: "Previous measure" },
      { keys: ["Shift", "←", "→"], description: "Extend selection" },
      { keys: ["Shift", "↑", "↓"], description: "Extend selection to the part above/below" },
      { keys: ["Ctrl", "A"], description: "Select all in current voice" },
    ],
  },
  {
    title: "Editing",
    shortcuts: [
      { keys: ["Delete"], description: "Delete note or selected range, replace with rests" },
      { keys: ["Ctrl", "Z"], description: "Undo" },
      { keys: ["Ctrl", "Y"], description: "Redo" },
      { keys: ["Ctrl", "Shift", "Z"], description: "Redo (alias)" },
      { keys: ["Ctrl", "C"], description: "Copy" },
      { keys: ["Ctrl", "V"], description: "Paste" },
      { keys: ["Ctrl", "X"], description: "Cut" },
      { keys: ["B"], description: "Open measure properties for the cursor's measure (select / input mode)" },
      { keys: ["Ctrl", "D"], description: "Duplicate measure" },
      { keys: ["Ctrl", "Enter"], description: "Insert measure after cursor" },
      { keys: ["Ctrl", "Backspace"], description: "Delete current measure" },
      { keys: ["Ctrl", "Shift", "Enter"], description: "Force line break after this bar" },
    ],
  },
  {
    title: "Lyrics",
    shortcuts: [
      { keys: ["Space"], description: "Advance to next note (in lyrics mode)" },
      { keys: ["-"], description: "Syllable break within word (hyphen)" },
      { keys: ["_"], description: "Melisma — extend the syllable across notes" },
      { keys: ["↑", "↓"], description: "Switch active verse (in lyrics mode)" },
      { keys: ["Shift", "←/→"], description: "Select a range of lyric slots (in lyrics mode)" },
      { keys: ["Delete"], description: "Clear the selected range's syllables on the active verse (in lyrics mode)" },
      { keys: ["Ctrl", "C"], description: "Copy the selected syllables of the active verse (in lyrics mode)" },
      { keys: ["Ctrl", "X"], description: "Cut the selected syllables (in lyrics mode)" },
      { keys: ["Ctrl", "V"], description: "Paste syllables from the cursor slot, 1:1" },
      { keys: ["Tab"], description: "Switch to the next part's lyrics" },
      { keys: ["Shift", "Tab"], description: "Switch to the previous part's lyrics" },
    ],
  },
  {
    // Chord mode only. Entry (Ctrl+Alt+C) and exit (Enter / Escape) live in the Modes section.
    title: "Chords",
    shortcuts: [
      { keys: ["Space"], description: "Save the chord and move to the next chord slot" },
      { keys: ["←", "→"], description: "Save, then move to the previous/next chord slot" },
      { keys: ["Shift", "←/→"], description: "Select a range of chord slots" },
      { keys: ["Backspace"], description: "Delete the last typed character" },
      { keys: ["Delete"], description: "Clear the chords in the range, or the chord at the cursor" },
      { keys: ["Ctrl", "C"], description: "Copy the chords in the range (chord clipboard)" },
      { keys: ["Ctrl", "X"], description: "Cut the chords in the range" },
      { keys: ["Ctrl", "V"], description: "Paste chords from the cursor slot, slot for slot" },
    ],
    typedText: {
      title: "Chord text",
      note: "Typed as text, not key bindings. Only Space moves to the next slot.",
      examples: [
        { keys: ["Bb"], description: "b after a root letter (or before a digit) is drawn as a flat sign" },
        { keys: ["F#"], description: "# is drawn as a sharp sign" },
      ],
    },
  },
  {
    title: "File",
    shortcuts: [
      { keys: ["Ctrl", "O"], description: "Open file" },
      { keys: ["Ctrl", "S"], description: "Save file" },
      { keys: ["?"], description: "Show this help" },
    ],
  },
]

// Most-used bindings. Repeats entries from the sections on purpose: quick reference, always open.
const essentialsGroup: ShortcutGroup = {
  title: "Essentials",
  shortcuts: [
    { keys: ["1 – 7"], description: "Enter note (scale degree)" },
    { keys: ["0"], description: "Enter rest" },
    { keys: ["Shift", "1–6"], description: "Set duration (whole … 32nd)" },
    { keys: ["."], description: "Insert a dot (sustain) note" },
    { keys: ["Ctrl + Enter"], description: "Insert measure" },
    { keys: ["←", "→"], description: "Move cursor left/right" },
    { keys: ["Escape"], description: "Step back: range → single → no cursor → select mode" },
    { keys: ["Ctrl", "Z"], description: "Undo" },
    { keys: ["Ctrl","Shift", "Z"], description: "Redo" },
    { keys: ["Ctrl", "S"], description: "Save file" },
  ],
}

// Bar-length-changing bindings: own section, last, warning-tinted, collapsed by default.
const emergencyGroup: ShortcutGroup = {
  title: "Emergency",
  shortcuts: [
    { keys: ["Ctrl", "Alt", "Shift", "Delete"], description: "Remove the cursor's note from its bar (bar gets shorter)" },
    { keys: ["Ctrl", "Alt", "Shift", "Insert"], description: "Insert a rest of the current duration before the cursor (bar gets longer)" },
  ],
}

interface ShortcutSection {
  title: string
  groupTitles: string[]   // titles from shortcutGroups, in display order
  modes: EditorMode[]     // modes the section's bindings work in, shown as chips on the heading
}

const ALL_MODES: EditorMode[] = ["select", "input", "lyrics", "annotation", "chord"]

const sections: ShortcutSection[] = [
  { title: "Writing notes", groupTitles: ["Pitch Entry", "Duration", "Articulation", "Tuplets"], modes: ["input", "select"] },
  { title: "Moving & selecting", groupTitles: ["Navigation"], modes: ["select", "input"] },
  { title: "Editing & measures", groupTitles: ["Editing", "Measure & Score"], modes: ["select", "input"] },
  { title: "Marks", groupTitles: ["Annotations", "Slur", "Repeats & Voltas"], modes: ["select", "input", "annotation"] },
  { title: "Lyrics", groupTitles: ["Lyrics"], modes: ["lyrics"] },
  { title: "Chords", groupTitles: ["Chords"], modes: ["chord"] },
  { title: "File & help", groupTitles: ["File"], modes: ALL_MODES },
]

// Sections that start collapsed. Every other collapsible section starts open.
const COLLAPSED_BY_DEFAULT = new Set([emergencyGroup.title])

// Stable DOM id for a section, so a Modes row can scroll to it.
function sectionDomId(title: string): string {
  return `shortcut-section-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
}

type Tone = "default" | "neutral" | "essential" | "warning"

const TONE_BOX: Record<Tone, string> = {
  default: "",
  neutral: "rounded-lg border border-border bg-muted/30 p-3",
  essential: "rounded-lg border border-cyan-500/40 bg-cyan-500/10 p-3",
  warning: "rounded-lg border border-amber-500/40 bg-amber-500/10 p-3",
}
const TONE_HEADING: Record<Tone, string> = {
  default: "text-muted-foreground",
  neutral: "text-foreground",
  essential: "text-cyan-400",
  warning: "text-amber-400",
}

export function Kbd({ children, typed = false }: { children: React.ReactNode; typed?: boolean }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-muted px-1.5 text-xs font-medium text-muted-foreground",
        typed && "border-dashed font-mono",
      )}
    >
      {children}
    </kbd>
  )
}

function ShortcutRows({ shortcuts, typed = false }: { shortcuts: ShortcutGroup["shortcuts"]; typed?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      {shortcuts.map((shortcut, i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-4 rounded-md px-2 py-1.5 hover:bg-muted/50"
        >
          <span className="text-sm text-foreground">
            {shortcutLabel(shortcut.description)}
          </span>
          <div className="flex items-center gap-0.5">
            {shortcut.keys.map((key, j) => (
              <span key={j} className="flex items-center">
                {j > 0 && (
                  <span className="mx-0.5 text-xs text-muted-foreground">
                    +
                  </span>
                )}
                <Kbd typed={typed}>{keyTokenLabel(key)}</Kbd>
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function ModeChips({ modes }: { modes: EditorMode[] }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {modes.map((mode) => (
        <span
          key={mode}
          className={cn("rounded border px-1.5 text-xs font-medium normal-case tracking-normal", MODE_COLORS[mode].chip)}
        >
          {MODE_LABELS[mode]}
        </span>
      ))}
    </span>
  )
}

// Titled block. The modal owns open state so a Modes row can open it.
function Section({
  title, tone = "default", collapsible = true, open = true, onOpenChange, modes, children,
}: {
  title: string
  tone?: Tone
  collapsible?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  modes?: EditorMode[]
  children: React.ReactNode
}) {
  const headingClass = cn("text-xs font-semibold uppercase tracking-wider", TONE_HEADING[tone])
  const id = sectionDomId(title)
  if (!collapsible) {
    return (
      <section id={id} className={cn("flex flex-col gap-2", TONE_BOX[tone])}>
        <h3 className={headingClass}>{title}</h3>
        {children}
      </section>
    )
  }
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} asChild>
      <section id={id} className={cn("flex flex-col gap-2", TONE_BOX[tone])}>
        <CollapsibleTrigger className="group flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronRight className={cn("h-4 w-4 shrink-0 transition-transform group-data-[state=open]:rotate-90", TONE_HEADING[tone])} />
          <h3 className={headingClass}>{title}</h3>
          {modes && <ModeChips modes={modes} />}
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-1">{children}</CollapsibleContent>
      </section>
    </Collapsible>
  )
}

// Alternative key combos for one action, e.g. "Enter  or  Ctrl + Alt + I".
export function KeyCombos({ combos }: { combos: string[][] }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {combos.map((combo, comboIndex) => (
        <span key={comboIndex} className="flex items-center gap-0.5">
          {comboIndex > 0 && <span className="mr-1 text-xs text-muted-foreground">or</span>}
          {combo.map((key, keyIndex) => (
            <span key={keyIndex} className="flex items-center">
              {keyIndex > 0 && <span className="mx-0.5 text-xs text-muted-foreground">+</span>}
              <Kbd>{keyTokenLabel(key)}</Kbd>
            </span>
          ))}
        </span>
      ))}
    </span>
  )
}

function ModesSection({ onGoToSection }: { onGoToSection: (title: string) => void }) {
  return (
    <Section title="Modes" tone="neutral" collapsible={false}>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {modeRows.map((row) => (
          <div key={row.mode} className={cn("flex flex-col gap-1.5 rounded-md border border-l-4 border-border/60 px-3 py-2", MODE_COLORS[row.mode].border)}>
            <div className="flex items-baseline justify-between gap-2">
              <span className={cn("text-sm font-semibold", MODE_COLORS[row.mode].text)}>{MODE_LABELS[row.mode]}</span>
              <button
                type="button"
                aria-label={`Go to the ${row.sectionTitle} shortcuts for ${MODE_LABELS[row.mode]} mode`}
                onClick={() => onGoToSection(row.sectionTitle)}
                className="rounded text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {row.sectionTitle} →
              </button>
            </div>
            <p className="text-sm text-muted-foreground">{row.purpose}</p>
            <div className="flex flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">Shortcut: <KeyCombos combos={row.enterKeys} /></span>
              {row.leaveKeys && (
                <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">Leave: <KeyCombos combos={row.leaveKeys} /></span>
              )}
            </div>
          </div>
        ))}
      </div>
    </Section>
  )
}

export function KeyboardShortcutsModal({
  open,
  onOpenChange,
  onOpenQuickGuide,
}: KeyboardShortcutsModalProps) {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({})
  const isSectionOpen = (title: string) => openSections[title] ?? !COLLAPSED_BY_DEFAULT.has(title)
  const setSectionOpen = (title: string, value: boolean) => setOpenSections((current) => ({ ...current, [title]: value }))

  // Opens the section if it is collapsed, then scrolls to it once it has rendered.
  const goToSection = (title: string) => {
    setSectionOpen(title, true)
    requestAnimationFrame(() => document.getElementById(sectionDomId(title))?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-5xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="text-lg">Keyboard Shortcuts</DialogTitle>
          <DialogDescription>
            New here?{" "}
            <button type="button" onClick={onOpenQuickGuide} className="rounded text-foreground underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Open the Quick Guide →
            </button>
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[70vh]">
          <div className="flex flex-col gap-5 p-1">
            <Section title={essentialsGroup.title} tone="essential" collapsible={false}>
              <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
                <ShortcutRows shortcuts={essentialsGroup.shortcuts.slice(0, 5)} />
                <ShortcutRows shortcuts={essentialsGroup.shortcuts.slice(5)} />
              </div>
            </Section>

            <ModesSection onGoToSection={goToSection} />

            {sections.map((section) => {
              const groups = section.groupTitles.map((title) => shortcutGroups.find((group) => group.title === title)!)
              return (
                <Section
                  key={section.title}
                  title={section.title}
                  modes={section.modes}
                  open={isSectionOpen(section.title)}
                  onOpenChange={(value) => setSectionOpen(section.title, value)}
                >
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {groups.map((group) => (
                      <div key={group.title} className="flex flex-col gap-2">
                        {groups.length > 1 && (
                          <h4 className="px-2 text-xs font-medium text-muted-foreground">{group.title}</h4>
                        )}
                        <ShortcutRows shortcuts={group.shortcuts} />
                        {group.typedText && (
                          <div className="mt-2 flex flex-col gap-1 border-t border-border/60 pt-2">
                            <h5 className="px-2 text-xs font-medium text-muted-foreground">{group.typedText.title}</h5>
                            <p className="px-2 text-xs text-muted-foreground">{group.typedText.note}</p>
                            <ShortcutRows shortcuts={group.typedText.examples} typed />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </Section>
              )
            })}

            <Section
              title={emergencyGroup.title}
              tone="warning"
              open={isSectionOpen(emergencyGroup.title)}
              onOpenChange={(value) => setSectionOpen(emergencyGroup.title, value)}
            >
              <ShortcutRows shortcuts={emergencyGroup.shortcuts} />
            </Section>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
