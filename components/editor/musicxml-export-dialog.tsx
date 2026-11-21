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
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  BASE_OCTAVE_MAX,
  BASE_OCTAVE_MIN,
  MUSICXML_FORMATS,
  OCTAVE_SHIFT_MAX,
  OCTAVE_SHIFT_MIN,
  partPrefsFor,
  tonicPitchLabel,
  type MusicXmlClef,
  type MusicXmlFormat,
  type MusicXmlPrefs,
} from "@/src/io/musicxml"

export interface ExportDialogPart {
  id: string
  name: string
  visible: boolean
}

interface MusicXmlExportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  parts: ExportDialogPart[]
  keyName: string                  // the score's opening key, for the register hint
  savedPrefs: MusicXmlPrefs        // from exportPrefs.musicxml (defaults when never exported)
  onExport: (prefs: MusicXmlPrefs, includedPartIds: string[]) => void
}

interface PartRow {
  include: boolean
  octaveShift: number
  clef: MusicXmlClef
}

const CLEF_LABELS: Record<MusicXmlClef, string> = {
  treble: "Treble",
  "treble-8vb": "Treble 8vb",
  bass: "Bass",
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index)
const BASE_OCTAVES = range(BASE_OCTAVE_MIN, BASE_OCTAVE_MAX)

const FORMAT_LABEL: Record<MusicXmlFormat, string> = {
  mxl: "Compressed (.mxl)",
  musicxml: "Uncompressed (.musicxml)",
}

const OCTAVE_SHIFTS = range(OCTAVE_SHIFT_MIN, OCTAVE_SHIFT_MAX)
const signed = (value: number) => (value > 0 ? `+${value}` : String(value))

// Rows start from the saved settings. Include is NOT saved: it starts from Part.visible.
// A clef follows the shift only when first filled; changing the shift later never moves it.
function buildRows(parts: ExportDialogPart[], savedPrefs: MusicXmlPrefs): Record<string, PartRow> {
  const rows: Record<string, PartRow> = {}
  for (const part of parts) {
    const saved = partPrefsFor(savedPrefs, part.id)
    rows[part.id] = { include: part.visible, octaveShift: saved.octaveShift, clef: saved.clef }
  }
  return rows
}

export function MusicXmlExportDialog({
  open,
  onOpenChange,
  parts,
  keyName,
  savedPrefs,
  onExport,
}: MusicXmlExportDialogProps) {
  const [baseOctave, setBaseOctave] = useState(savedPrefs.baseOctave)
  const [format, setFormat] = useState<MusicXmlFormat>(savedPrefs.format)
  const [rows, setRows] = useState<Record<string, PartRow>>(() => buildRows(parts, savedPrefs))

  // Re-fill each time the dialog opens.
  useEffect(() => {
    if (!open) return
    setBaseOctave(savedPrefs.baseOctave)
    setFormat(savedPrefs.format)
    setRows(buildRows(parts, savedPrefs))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refill on open only
  }, [open])

  const updateRow = (partId: string, patch: Partial<PartRow>) =>
    setRows((previous) => ({ ...previous, [partId]: { ...previous[partId], ...patch } }))

  const includedPartIds = parts.filter((part) => rows[part.id]?.include).map((part) => part.id)

  const handleExport = () => {
    // Keep stored entries for part ids that are not in this score (harmless, ignored here).
    const nextParts = { ...savedPrefs.parts }
    for (const part of parts) {
      const row = rows[part.id]
      if (row) nextParts[part.id] = { octaveShift: row.octaveShift, clef: row.clef }
    }
    onExport({ baseOctave, format, parts: nextParts }, includedPartIds)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Export MusicXML</DialogTitle>
          <DialogDescription>
            Choose where an undotted 1 lands on the staff, and which parts to write.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-4 py-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="musicxml-base-octave">Base octave</Label>
            <span className="text-xs text-muted-foreground">Octave of an undotted 1 for a part with shift 0.</span>
          </div>
          <Select value={String(baseOctave)} onValueChange={(value) => setBaseOctave(Number(value))}>
            <SelectTrigger id="musicxml-base-octave" className="w-20"><SelectValue /></SelectTrigger>
            <SelectContent>
              {BASE_OCTAVES.map((octave) => (
                <SelectItem key={octave} value={String(octave)}>{octave}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center justify-between gap-4 py-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="musicxml-format">Format</Label>
            <span className="text-xs text-muted-foreground">Compressed files are smaller. Both open in MuseScore, Sibelius and Finale.</span>
          </div>
          <Select value={format} onValueChange={(value) => setFormat(value as MusicXmlFormat)}>
            <SelectTrigger id="musicxml-format" className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              {MUSICXML_FORMATS.map((option) => (
                <SelectItem key={option} value={option}>{FORMAT_LABEL[option]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-3 border-t pt-3">
          <div className="grid grid-cols-[1fr_5.5rem_8rem] items-center gap-2 text-xs text-muted-foreground">
            <span>Part</span>
            <span>Octave shift</span>
            <span>Clef</span>
          </div>
          {parts.map((part) => {
            const row = rows[part.id]
            if (!row) return null
            return (
              <div key={part.id} className="flex flex-col gap-1">
                <div className="grid grid-cols-[1fr_5.5rem_8rem] items-center gap-2">
                  <label className="flex min-w-0 items-center gap-2 text-sm">
                    <Checkbox
                      checked={row.include}
                      onCheckedChange={(checked) => updateRow(part.id, { include: checked === true })}
                      aria-label={`Include ${part.name}`}
                    />
                    <span className="truncate">{part.name}</span>
                  </label>
                  <Select
                    value={String(row.octaveShift)}
                    onValueChange={(value) => updateRow(part.id, { octaveShift: Number(value) })}
                  >
                    <SelectTrigger aria-label={`Octave shift for ${part.name}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {OCTAVE_SHIFTS.map((shift) => (
                        <SelectItem key={shift} value={String(shift)}>{signed(shift)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={row.clef}
                    onValueChange={(value) => updateRow(part.id, { clef: value as MusicXmlClef })}
                  >
                    <SelectTrigger aria-label={`Clef for ${part.name}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(Object.keys(CLEF_LABELS) as MusicXmlClef[]).map((clef) => (
                        <SelectItem key={clef} value={clef}>{CLEF_LABELS[clef]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <span className="pl-6 text-xs text-muted-foreground">
                  An undotted 1 sounds as {tonicPitchLabel(keyName, baseOctave, row.octaveShift)}
                </span>
              </div>
            )
          })}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleExport} disabled={includedPartIds.length === 0}>Export</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
