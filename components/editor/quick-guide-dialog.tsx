"use client"

import { Fragment } from "react"
import { ArrowRight, FileMusic, MousePointerClick } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"
import { keyTokenLabel, shortcutLabel } from "@/src/lib/platform"
import { Kbd, KeyCombos, MODE_COLORS, MODE_LABELS, type EditorMode } from "@/components/editor/keyboard-shortcuts-modal"

// Quick Guide: task-first help for new users, built to be skimmed.
// Convert strip first: turning a not balok score into not angka is what most new users come for.
// Rules: no paragraphs. A row is a task, its keys, and at most one short mouse route or tip.
// The full key list stays in the Keyboard Shortcuts dialog (`?`). Ctrl/Alt show as Cmd/Option on a Mac.

interface QuickGuideDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenShortcuts: () => void
  onImportMusicXml: () => void
}

// One step of a key sequence: a key combo (["Ctrl", "C"]) or a plain action word ("select").
type Step = string[] | string

interface TaskRow {
  task: string
  steps: Step[]
  mouse?: string   // the mouse route, when there is one
  tip?: string     // one short extra, e.g. "0 = rest"
  keyTips?: [key: string, label: string][]   // in-mode keys as chips, e.g. Space = next
}

interface TaskTable {
  title: string
  rows: TaskRow[]
}

const SELECT_STEP = "select"

const taskTables: TaskTable[] = [
  {
    title: "Notes",
    rows: [
      { task: "Type notes", steps: [["Enter"], ["1 – 7"]], tip: "0 = rest" },
      { task: "Set the length", steps: [["Shift", "1–6"]], tip: "whole … 32nd, before typing or on a note" },
      { task: "Hold a note longer", steps: [["."]], tip: "each dot = one more step" },
      { task: "Hold into the next bar", steps: [["-"]], tip: "tie, on the bar's last note" },
      { task: "Make a triplet", steps: [SELECT_STEP, ["Alt", "3"]], tip: "Alt+2–7 other tuplets, again = undo" },
      { task: "Add a slur", steps: [SELECT_STEP, ["Ctrl", "Shift", "S"]], tip: "x flips above / below" },
      { task: "Copy & paste", steps: [SELECT_STEP, ["Ctrl", "C"], ["Ctrl", "V"]], tip: "Lyrics / Annotation mode: copies only those" },
    ],
  },
  {
    title: "Bars",
    rows: [
      { task: "Insert a bar", steps: [["Ctrl", "Enter"]], mouse: "Right-click → Insert measure after" },
      { task: "Delete a bar", steps: [["Ctrl", "Backspace"]], mouse: "Right-click → Delete measure" },
      { task: "Start a new line", steps: [["Ctrl", "Shift", "Enter"]], mouse: "Right-click → Force line break" },
      { task: "New line inside a bar", steps: [], mouse: "Right-click a note → Force line break after this note" },
      { task: "Change key", steps: [["Ctrl", "K"]] },
      { task: "Change time signature", steps: [["Ctrl", "Shift", "K"]] },
      { task: "Add repeats", steps: [["B"]], mouse: "Click a barline → Toggle repeat on right panel" },
      { task: "Add 1st / 2nd ending", steps: [SELECT_STEP, ["Ctrl", "Shift", "B"]] },
    ],
  },
  {
    title: "Lyrics, chords & marks",
    rows: [
      { task: "Add lyrics", steps: [["Ctrl", "Alt", "L"]], mouse: "Click a lyric", keyTips: [["Space", "next"], ["-", "hyphen"], ["_", "hold"]] },
      { task: "Add chords", steps: [["Ctrl", "Alt", "C"]], keyTips: [["Space", "next slot"]] },
      { task: "Add dynamics or text", steps: [["Ctrl", "Alt", "K"]], tip: "then use the right panel" },
    ],
  },
  {
    title: "File",
    rows: [
      { task: "Save", steps: [["Ctrl", "S"]] },
      { task: "Polish before printing", steps: [], mouse: "Settings (top right) → Print Finishing" },
      { task: "Print or PDF", steps: [], mouse: "Export PDF (top right)" },
      { task: "From not balok", steps: [], mouse: "File → Import MusicXML…" },
      { task: "To not balok", steps: [], mouse: "File → Export MusicXML" },
      { task: "Undo", steps: [["Ctrl", "Z"]] },
      { task: "Redo", steps: [["Ctrl", "Shift", "Z"]] },
    ],
  },
]

const guideModes: { mode: EditorMode; purpose: string; keys: string[][] }[] = [
  { mode: "select", purpose: "Pick & edit", keys: [["Ctrl", "Alt", "S"]] },
  { mode: "input", purpose: "Type notes", keys: [["Enter"]] },
  { mode: "lyrics", purpose: "Syllables", keys: [["Ctrl", "Alt", "L"]] },
  { mode: "annotation", purpose: "Dynamics, text", keys: [["Ctrl", "Alt", "K"]] },
  { mode: "chord", purpose: "Chord names", keys: [["Ctrl", "Alt", "C"]] },
]

// Sample numerals for the step-3 preview strip: a bar of 4/4 with a rest.
const PREVIEW_NUMERALS = ["1", "2", "3", "0"]

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{children}</h3>
}

function StepCard({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-3 text-center">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-cyan-500/20 text-xs font-bold text-cyan-300">{number}</span>
      <span className="text-sm font-semibold text-foreground">{title}</span>
      {children}
    </div>
  )
}

// One slim strip, so it points the way without pulling focus from the typing guide below.
const CONVERT_STEPS = [".mxl / .musicxml", "File → Import MusicXML"]

function ConvertStrip({ onImportMusicXml }: { onImportMusicXml: () => void }) {
  return (
    <section className="flex flex-col gap-1 rounded-md border border-l-4 border-border/60 border-l-emerald-500 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <FileMusic className="h-4 w-4 text-emerald-500" /> Not balok → not angka
        </span>
        <span className="flex flex-wrap items-center gap-1 text-xs">
          {CONVERT_STEPS.map((step, i) => (
            <Fragment key={step}>
              {i > 0 && <ArrowRight className="h-3 w-3 text-muted-foreground" />}
              <span className="rounded border border-border bg-muted/40 px-1.5 py-0.5 text-foreground">{step}</span>
            </Fragment>
          ))}
        </span>
        <Button size="sm" className="ml-auto h-7 px-2.5 text-xs" onClick={onImportMusicXml}>Import…</Button>
      </div>
      <span className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
        <span>Only a PDF? Open it in MuseScore first</span>
        <span>Back to not balok: File → Export MusicXML</span>
      </span>
    </section>
  )
}

function StartSteps() {
  return (
    <section className="flex flex-col gap-2">
      <SectionHeading>Start in 3 steps</SectionHeading>
      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
        <StepCard number={1} title="Click a bar">
          <span className="flex items-center gap-1 text-xs text-muted-foreground"><MousePointerClick className="h-3.5 w-3.5" /> on the score</span>
        </StepCard>
        <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
        <StepCard number={2} title="Input mode">
          <span className="flex items-center gap-1.5">
            <Kbd>{keyTokenLabel("Enter")}</Kbd>
            <span className={cn("rounded border px-1.5 text-xs font-medium", MODE_COLORS.input.chip)}>{MODE_LABELS.input}</span>
          </span>
        </StepCard>
        <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
        <StepCard number={3} title="Type 1 – 7">
          <span className="flex items-center gap-3 rounded border border-border bg-background px-3 py-0.5 font-mono text-base text-foreground" aria-label="Preview: 1 2 3 rest">
            <span className="text-muted-foreground">|</span>
            {PREVIEW_NUMERALS.map((numeral, i) => <span key={i}>{numeral}</span>)}
            <span className="text-muted-foreground">|</span>
          </span>
        </StepCard>
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><Kbd>Esc</Kbd> step back</span>
        <span className="flex items-center gap-1.5"><KeyCombos combos={[["Ctrl", "Z"]]} /> undo</span>
        <span className="flex items-center gap-1.5"><Kbd>?</Kbd> all shortcuts</span>
      </p>
    </section>
  )
}

function ModeStrip() {
  return (
    <section className="flex flex-col gap-2">
      <SectionHeading>Modes: what your keys do</SectionHeading>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {guideModes.map((entry) => (
          <div key={entry.mode} className={cn("flex flex-col gap-1 rounded-md border border-l-4 border-border/60 px-2.5 py-1.5", MODE_COLORS[entry.mode].border)}>
            <span className={cn("text-sm font-semibold", MODE_COLORS[entry.mode].text)}>{MODE_LABELS[entry.mode]}</span>
            <span className="text-xs text-muted-foreground">{entry.purpose}</span>
            <KeyCombos combos={entry.keys} />
          </div>
        ))}
      </div>
    </section>
  )
}

function StepSequence({ steps }: { steps: Step[] }) {
  if (steps.length === 0) return null
  return (
    <span className="flex flex-wrap items-center gap-1">
      {steps.map((step, i) => (
        <Fragment key={i}>
          {i > 0 && <ArrowRight className="h-3 w-3 text-muted-foreground" />}
          {typeof step === "string"
            ? <span className="text-xs italic text-muted-foreground">{step}</span>
            : <KeyCombos combos={[step]} />}
        </Fragment>
      ))}
    </span>
  )
}

function TaskTableView({ table }: { table: TaskTable }) {
  return (
    <section className="flex flex-col gap-1.5">
      <SectionHeading>{table.title}</SectionHeading>
      <div className="overflow-hidden rounded-md border border-border/60">
        <table className="w-full text-sm">
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.task} className="border-b border-border/40 last:border-b-0 hover:bg-muted/40">
                <td className="w-[38%] px-2.5 py-1.5 align-top font-medium text-foreground">{row.task}</td>
                <td className="px-2.5 py-1.5 align-top">
                  <div className="flex flex-col gap-0.5">
                    <StepSequence steps={row.steps} />
                    {row.mouse && (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <MousePointerClick className="h-3 w-3 shrink-0" /> {row.mouse}
                      </span>
                    )}
                    {row.tip && <span className="text-xs text-muted-foreground">{shortcutLabel(row.tip)}</span>}
                    {row.keyTips && (
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-muted-foreground">
                        {row.keyTips.map(([key, label]) => (
                          <span key={key} className="flex items-center gap-1"><Kbd>{keyTokenLabel(key)}</Kbd> {label}</span>
                        ))}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function QuickGuideDialog({ open, onOpenChange, onOpenShortcuts, onImportMusicXml }: QuickGuideDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-5xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="text-lg">Quick Guide</DialogTitle>
          <DialogDescription>
            Common tasks at a glance.{" "}
            <button type="button" onClick={onOpenShortcuts} className="rounded text-foreground underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
              Every shortcut →
            </button>
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-[70vh]">
          <div className="flex flex-col gap-5 p-1">
            <ConvertStrip onImportMusicXml={onImportMusicXml} />
            <StartSteps />
            <ModeStrip />
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 lg:grid-cols-2">
              {taskTables.map((table) => <TaskTableView key={table.title} table={table} />)}
            </div>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
