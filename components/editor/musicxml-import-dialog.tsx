"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { MAX_OCTAVE } from "@/src/model"
import {
  BASE_OCTAVE_MAX,
  BASE_OCTAVE_MIN,
  MAX_INCLUDED_CANDIDATES,
  OCTAVE_SHIFT_MAX,
  OCTAVE_SHIFT_MIN,
  dotRangeOf,
  regimeForChoice,
  type ImportChoices,
  type ImportScan,
} from "@/src/io/musicxml"

interface MusicXmlImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  scan: ImportScan | null
  onImport: (choices: ImportChoices) => void
}

interface CandidateRow {
  include: boolean
  name: string
  octaveShift: number
}

// Keys Fonata can store (key-mapping.ts).
const KEYS = ["C", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B"]
const TONIC_MODES = [
  { value: "do", label: "Do = (major)" },
  { value: "la", label: "La = (minor)" },
] as const

const DEFAULT_BASE_OCTAVE = 4
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index)
const BASE_OCTAVES = range(BASE_OCTAVE_MIN, BASE_OCTAVE_MAX)
const OCTAVE_SHIFTS = range(OCTAVE_SHIFT_MIN, OCTAVE_SHIFT_MAX)
const signed = (value: number) => (value > 0 ? `+${value}` : String(value))

function buildRows(scan: ImportScan): Record<string, CandidateRow> {
  const rows: Record<string, CandidateRow> = {}
  // The shift is never guessed from the clef or the range: every row starts at 0.
  for (const candidate of scan.candidates) {
    rows[candidate.id] = { include: candidate.includedByDefault, name: candidate.defaultName, octaveShift: 0 }
  }
  return rows
}

export function MusicXmlImportDialog({ open, onOpenChange, scan, onImport }: MusicXmlImportDialogProps) {
  const [keyName, setKeyName] = useState("C")
  const [tonicMode, setTonicMode] = useState<"do" | "la">("do")
  const [baseOctave, setBaseOctave] = useState(DEFAULT_BASE_OCTAVE)
  const [rows, setRows] = useState<Record<string, CandidateRow>>({})

  // Re-fill from the scan each time a file is read.
  useEffect(() => {
    if (!scan) return
    setKeyName(scan.defaultKeyName)
    setTonicMode(scan.defaultTonicMode)
    setBaseOctave(DEFAULT_BASE_OCTAVE)
    setRows(buildRows(scan))
  }, [scan])

  if (!scan) return null

  const updateRow = (id: string, patch: Partial<CandidateRow>) =>
    setRows((previous) => ({ ...previous, [id]: { ...previous[id], ...patch } }))

  const includedCount = scan.candidates.filter((candidate) => rows[candidate.id]?.include).length
  const atLimit = includedCount >= MAX_INCLUDED_CANDIDATES
  const regime = regimeForChoice(keyName, scan.firstKey?.fifths ?? 0)

  const handleImport = () => {
    onImport({
      keyName,
      tonicMode,
      baseOctave,
      candidates: scan.candidates.map((candidate) => {
        const row = rows[candidate.id]
        return {
          id: candidate.id,
          included: row.include,
          name: row.name.trim() === "" ? candidate.defaultName : row.name.trim(),
          octaveShift: row.octaveShift,
        }
      }),
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import MusicXML</DialogTitle>
          <DialogDescription>
            Pick the key, and which voices become parts. The octave shift moves a voice up or down so its
            octave dots stay small.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-4 py-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="musicxml-import-key">Key (Do =)</Label>
            <Select value={keyName} onValueChange={setKeyName}>
              <SelectTrigger id="musicxml-import-key"><SelectValue /></SelectTrigger>
              <SelectContent>
                {KEYS.map((key) => <SelectItem key={key} value={key}>{key}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="musicxml-import-mode">Tonic mode</Label>
            <Select value={tonicMode} onValueChange={(value) => setTonicMode(value as "do" | "la")}>
              <SelectTrigger id="musicxml-import-mode"><SelectValue /></SelectTrigger>
              <SelectContent>
                {TONIC_MODES.map((mode) => <SelectItem key={mode.value} value={mode.value}>{mode.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="musicxml-import-base">Base octave</Label>
            <Select value={String(baseOctave)} onValueChange={(value) => setBaseOctave(Number(value))}>
              <SelectTrigger id="musicxml-import-base"><SelectValue /></SelectTrigger>
              <SelectContent>
                {BASE_OCTAVES.map((octave) => <SelectItem key={octave} value={String(octave)}>{octave}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Base octave is the octave of an undotted 1 for a voice with shift 0 (4 = the octave of middle C).
        </p>

        <div className="flex flex-col gap-3 border-t pt-3">
          <div className="grid grid-cols-[1fr_9rem_5.5rem] items-center gap-2 text-xs text-muted-foreground">
            <span>Voice ({includedCount} of {MAX_INCLUDED_CANDIDATES} at most)</span>
            <span>Name</span>
            <span>Octave shift</span>
          </div>
          {scan.candidates.map((candidate) => {
            const row = rows[candidate.id]
            if (!row) return null
            const dotRange = dotRangeOf(candidate.diatonic, regime, baseOctave, row.octaveShift, MAX_OCTAVE)
            const beyond = dotRange?.beyondLimit ?? 0
            return (
              <div key={candidate.id} className="flex flex-col gap-1">
                <div className="grid grid-cols-[1fr_9rem_5.5rem] items-center gap-2">
                  <label className="flex min-w-0 items-center gap-2 text-sm">
                    <Checkbox
                      checked={row.include}
                      disabled={!row.include && atLimit}
                      onCheckedChange={(checked) => updateRow(candidate.id, { include: checked === true })}
                      aria-label={`Include ${candidate.defaultName}`}
                    />
                    <span className="truncate text-muted-foreground">{candidate.defaultName}</span>
                  </label>
                  <Input
                    value={row.name}
                    onChange={(event) => updateRow(candidate.id, { name: event.target.value })}
                    aria-label={`Name for ${candidate.defaultName}`}
                    className="h-9"
                  />
                  <Select
                    value={String(row.octaveShift)}
                    onValueChange={(value) => updateRow(candidate.id, { octaveShift: Number(value) })}
                  >
                    <SelectTrigger aria-label={`Octave shift for ${candidate.defaultName}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {OCTAVE_SHIFTS.map((shift) => <SelectItem key={shift} value={String(shift)}>{signed(shift)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <span
                  className={`pl-6 text-xs ${beyond > 0 ? "font-medium text-destructive" : "text-muted-foreground"}`}
                  data-testid={`dot-range-${candidate.id}`}
                >
                  {dotRange === null
                    ? "No notes"
                    : `${signed(dotRange.lowest)} … ${signed(dotRange.highest)} dots`}
                  {beyond > 0
                    ? ` · ${beyond} ${beyond === 1 ? "note is" : "notes are"} beyond ±${MAX_OCTAVE} dots`
                    : ""}
                </span>
              </div>
            )
          })}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleImport} disabled={includedCount === 0}>Import</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
