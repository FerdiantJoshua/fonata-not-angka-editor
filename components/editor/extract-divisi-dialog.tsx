"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import type { Score } from "@/src/model"
import { extractedPartName, partById, type DivisiTarget } from "@/src/model/accessors"
import { planDivisiExtraction, type DivisiExtractionResult } from "@/src/model/mutations"

// Extract divisi (spec §3.14): moves the lowest pitch of each split note in one part to
// another part, or to a new part right under it. Opened from the part's ⋯ menu or the
// post-import hint. The preview runs the real extraction, so its counts are exact.

export interface ExtractDivisiRequest {
  sourcePartId: string
  target: DivisiTarget
}

interface ExtractDivisiDialogProps {
  score: Score
  request: ExtractDivisiRequest | null
  // Bars the current range selection touches (inclusive), or null with no range selection.
  selectedBars: { start: number; end: number } | null
  onClose: () => void
  onConfirm: (result: DivisiExtractionResult) => void
}

const NEW_PART_VALUE = "__new__"

export function ExtractDivisiDialog({ score, request, selectedBars, onClose, onConfirm }: ExtractDivisiDialogProps) {
  const [targetValue, setTargetValue] = useState(NEW_PART_VALUE)
  const [scope, setScope] = useState<"part" | "selection">("part")
  const [copyUnisons, setCopyUnisons] = useState(true)

  // Reset the controls each time the dialog opens for a (new) request.
  useEffect(() => {
    if (!request) return
    setTargetValue(request.target.kind === "part" ? request.target.partId : NEW_PART_VALUE)
    setScope("part")
    setCopyUnisons(true)
  }, [request])

  const source = request ? partById(score, request.sourcePartId) : undefined
  const target: DivisiTarget = targetValue === NEW_PART_VALUE ? { kind: "new" } : { kind: "part", partId: targetValue }
  const measureRange = scope === "selection" && selectedBars ? selectedBars : undefined

  const preview = useMemo(() => {
    if (!request || !source) return null
    return planDivisiExtraction(score, { sourcePartId: source.id, target, measureRange, copyUnisons })
    // target is rebuilt each render from targetValue, so depend on that instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score, request, source, targetValue, measureRange?.start, measureRange?.end, copyUnisons])

  if (!request || !source) return null

  const newPartName = extractedPartName(score, source.id)
  const otherParts = score.parts.filter((part) => part.id !== source.id)
  const moves = preview ? preview.splitCount + preview.unisonCount : 0
  const nothingReason = !preview || moves > 0 ? null
    : preview.skippedCount > 0
      ? `Nothing fits: the target already has notes wherever ${source.name} splits.`
      : `${source.name} has no split notes${measureRange ? " in the selected bars" : ""}.`

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Extract divisi from {source.name}</DialogTitle>
          <DialogDescription>
            Moves the lowest pitch of each split note to another part. The other pitches stay on {source.name}.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 text-sm">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="extract-divisi-target">Move to</Label>
            <Select value={targetValue} onValueChange={setTargetValue}>
              <SelectTrigger id="extract-divisi-target"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NEW_PART_VALUE}>New part — {newPartName}</SelectItem>
                {otherParts.map((part) => <SelectItem key={part.id} value={part.id}>{part.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <RadioGroup value={scope} onValueChange={(value) => setScope(value as "part" | "selection")} className="gap-1.5">
            <Label className="mb-0.5">Bars</Label>
            <div className="flex items-center gap-2">
              <RadioGroupItem value="part" id="extract-divisi-scope-part" />
              <Label htmlFor="extract-divisi-scope-part" className="font-normal">Whole part</Label>
            </div>
            <div className="flex items-center gap-2">
              <RadioGroupItem value="selection" id="extract-divisi-scope-selection" disabled={!selectedBars} />
              <Label htmlFor="extract-divisi-scope-selection" className={`font-normal ${selectedBars ? "" : "text-muted-foreground"}`}>
                Selected bars only{selectedBars ? ` (${selectedBars.start + 1}–${selectedBars.end + 1})` : ""}
              </Label>
            </div>
          </RadioGroup>

          <div className="flex items-start gap-2">
            <Checkbox id="extract-divisi-unisons" checked={copyUnisons} onCheckedChange={(checked) => setCopyUnisons(checked === true)} />
            <div className="flex flex-col gap-0.5">
              <Label htmlFor="extract-divisi-unisons" className="font-normal">Copy unison notes</Label>
              <span className="text-xs text-muted-foreground">
                A single note between split notes (no rest in between) is copied too, since both parts sing it.
              </span>
            </div>
          </div>

          {preview && (
            <div className="rounded-md border bg-muted/40 p-3" aria-live="polite">
              {nothingReason ? (
                <p className="text-muted-foreground">{nothingReason}</p>
              ) : (
                <ul className="space-y-0.5">
                  <li><strong>{preview.splitCount}</strong> split {preview.splitCount === 1 ? "pitch moves" : "pitches move"}</li>
                  {copyUnisons && <li><strong>{preview.unisonCount}</strong> unison {preview.unisonCount === 1 ? "note is" : "notes are"} copied</li>}
                  <li>
                    <strong>{preview.skippedCount}</strong> skipped
                    {preview.skippedCount > 0 && ` — the target already has notes there (bars ${preview.skippedBars.join(", ")}${preview.skippedCount > preview.skippedBars.length ? ", …" : ""})`}
                  </li>
                </ul>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={moves === 0} onClick={() => preview && onConfirm(preview)}>Extract</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
