"use client"

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"

interface KeyboardShortcutsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

interface ShortcutGroup {
  title: string
  shortcuts: { keys: string[]; description: string }[]
}

const shortcutGroups: ShortcutGroup[] = [
  {
    title: "Pitch Entry",
    shortcuts: [
      { keys: ["1", "–", "7"], description: "Enter note (scale degree)" },
      { keys: ["0"], description: "Enter rest" },
      { keys: ["Ctrl", "↑"], description: "Raise octave (dot above)" },
      { keys: ["Ctrl", "↓"], description: "Lower octave (dot below)" },
      { keys: ["Shift", "S"], description: "Toggle sharp" },
      { keys: ["Shift", "F"], description: "Toggle flat" },
      { keys: ["/"], description: "Toggle sharp (alias)" },
      { keys: ["\\"], description: "Toggle flat (alias)" },
      { keys: ["N"], description: "Toggle natural" },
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
      { keys: ["Ctrl", "Alt", "K"], description: "Enter annotation mode" },
      { keys: ["Ctrl", "Shift", "H"], description: "Add a crescendo hairpin over the selection" },
      { keys: ["Alt", "↑", "↓"], description: "Cycle co-located (stacked) annotations" },
    ],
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
      { keys: ["Enter"], description: "Enter input mode at the cursor" },
      { keys: ["Ctrl", "Alt", "I"], description: "Enter input mode" },
      { keys: ["Ctrl", "Alt", "S"], description: "Enter select mode" },
      { keys: ["Escape"], description: "Step back: range → single → no cursor → select mode" },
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
      { keys: ["Ctrl", "Alt", "L"], description: "Enter lyrics mode" },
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
      { keys: ["Enter"], description: "Exit lyrics mode" },
    ],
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
    { keys: ["1", "–", "7"], description: "Enter note (scale degree)" },
    { keys: ["0"], description: "Enter rest" },
    { keys: ["Shift", "1–6"], description: "Set duration (whole … 32nd)" },
    { keys: ["."], description: "Insert a dot (sustain) note" },
    { keys: ["←", "→"], description: "Move cursor left/right" },
    { keys: ["Tab"], description: "Next measure" },
    { keys: ["Enter"], description: "Enter input mode at the cursor" },
    { keys: ["Escape"], description: "Step back: range → single → no cursor → select mode" },
    { keys: ["Ctrl", "Z"], description: "Undo" },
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
}

const sections: ShortcutSection[] = [
  { title: "Writing notes", groupTitles: ["Pitch Entry", "Duration", "Articulation", "Tuplets"] },
  { title: "Moving & selecting", groupTitles: ["Navigation"] },
  { title: "Editing & measures", groupTitles: ["Editing", "Measure & Score"] },
  { title: "Marks", groupTitles: ["Slur", "Repeats & Voltas", "Annotations"] },
  { title: "Lyrics", groupTitles: ["Lyrics"] },
  { title: "File & help", groupTitles: ["File"] },
]

type Tone = "default" | "info" | "warning"

const TONE_BOX: Record<Tone, string> = {
  default: "",
  info: "rounded-lg border border-sky-500/40 bg-sky-500/10 p-3",
  warning: "rounded-lg border border-amber-500/40 bg-amber-500/10 p-3",
}
const TONE_HEADING: Record<Tone, string> = {
  default: "text-muted-foreground",
  info: "text-sky-400",
  warning: "text-amber-400",
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-muted px-1.5 text-xs font-medium text-muted-foreground">
      {children}
    </kbd>
  )
}

function ShortcutRows({ shortcuts }: { shortcuts: ShortcutGroup["shortcuts"] }) {
  return (
    <div className="flex flex-col gap-1.5">
      {shortcuts.map((shortcut, i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-4 rounded-md px-2 py-1.5 hover:bg-muted/50"
        >
          <span className="text-sm text-foreground">
            {shortcut.description}
          </span>
          <div className="flex items-center gap-0.5">
            {shortcut.keys.map((key, j) => (
              <span key={j} className="flex items-center">
                {j > 0 && (
                  <span className="mx-0.5 text-xs text-muted-foreground">
                    +
                  </span>
                )}
                <Kbd>{key}</Kbd>
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// Titled block. `defaultOpen` applies only when `collapsible`.
function Section({
  title, tone = "default", collapsible = true, defaultOpen = true, children,
}: {
  title: string
  tone?: Tone
  collapsible?: boolean
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const headingClass = cn("text-xs font-semibold uppercase tracking-wider", TONE_HEADING[tone])
  if (!collapsible) {
    return (
      <section className={cn("flex flex-col gap-2", TONE_BOX[tone])}>
        <h3 className={headingClass}>{title}</h3>
        {children}
      </section>
    )
  }
  return (
    <Collapsible defaultOpen={defaultOpen} asChild>
      <section className={cn("flex flex-col gap-2", TONE_BOX[tone])}>
        <CollapsibleTrigger className="group flex items-center gap-1.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronRight className={cn("h-4 w-4 shrink-0 transition-transform group-data-[state=open]:rotate-90", TONE_HEADING[tone])} />
          <h3 className={headingClass}>{title}</h3>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-1">{children}</CollapsibleContent>
      </section>
    </Collapsible>
  )
}

export function KeyboardShortcutsModal({
  open,
  onOpenChange,
}: KeyboardShortcutsModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-5xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="text-lg">Keyboard Shortcuts</DialogTitle>
        </DialogHeader>
        <ScrollArea className="max-h-[70vh]">
          <div className="flex flex-col gap-5 p-1">
            <Section title={essentialsGroup.title} tone="info" collapsible={false}>
              <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2">
                <ShortcutRows shortcuts={essentialsGroup.shortcuts.slice(0, 5)} />
                <ShortcutRows shortcuts={essentialsGroup.shortcuts.slice(5)} />
              </div>
            </Section>

            {sections.map((section) => {
              const groups = section.groupTitles.map((title) => shortcutGroups.find((group) => group.title === title)!)
              return (
                <Section key={section.title} title={section.title}>
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {groups.map((group) => (
                      <div key={group.title} className="flex flex-col gap-2">
                        {groups.length > 1 && (
                          <h4 className="px-2 text-xs font-medium text-muted-foreground">{group.title}</h4>
                        )}
                        <ShortcutRows shortcuts={group.shortcuts} />
                      </div>
                    ))}
                  </div>
                </Section>
              )
            })}

            <Section title={emergencyGroup.title} tone="warning" defaultOpen={false}>
              <ShortcutRows shortcuts={emergencyGroup.shortcuts} />
            </Section>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
