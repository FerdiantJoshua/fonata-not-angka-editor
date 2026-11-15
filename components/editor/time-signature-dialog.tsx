"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Toggle } from "@/components/ui/toggle"
import { Bold, Italic } from "lucide-react"
import { resolveChangeLabelStyle } from "@/src/model/accessors"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface TimeSignatureDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  measureIndex: number | null
  barNumber: number | null
  currentTimeSignatureChange: { numerator: number; denominator: number; italic?: boolean; bold?: boolean } | null // existing Measure.timeSignatureChange at the target measure
  effectiveTimeSignature: { numerator: number; denominator: number }            // meter in effect at the target measure (seeds the selectors when there's no existing change)
  onConfirm: (ts: { numerator: number; denominator: number; italic: boolean; bold: boolean }) => void
  onClear: () => void
}

const numerators = Array.from({ length: 11 }, (_, i) => i + 2) // 2–12
const denominators = [2, 4, 8]

export function TimeSignatureDialog({
  open,
  onOpenChange,
  measureIndex,
  barNumber,
  currentTimeSignatureChange,
  effectiveTimeSignature,
  onConfirm,
  onClear,
}: TimeSignatureDialogProps) {
  const seed = currentTimeSignatureChange ?? effectiveTimeSignature
  const [numerator, setNumerator] = useState<number>(seed.numerator)
  const [denominator, setDenominator] = useState<number>(seed.denominator)
  const [italic, setItalic] = useState<boolean>(resolveChangeLabelStyle("meter", currentTimeSignatureChange).italic)
  const [bold, setBold] = useState<boolean>(resolveChangeLabelStyle("meter", currentTimeSignatureChange).bold)

  // Re-seed the selectors each time the dialog opens for a (possibly different) measure.
  useEffect(() => {
    if (open) {
      const s = currentTimeSignatureChange ?? effectiveTimeSignature
      setNumerator(s.numerator)
      setDenominator(s.denominator)
      const style = resolveChangeLabelStyle("meter", currentTimeSignatureChange)
      setItalic(style.italic)
      setBold(style.bold)
    }
  }, [open, currentTimeSignatureChange, effectiveTimeSignature])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Time Signature Change</DialogTitle>
          <DialogDescription>
            {measureIndex !== null
              ? `Set the time signature change at bar ${barNumber}. It is stored on the measure (not as an annotation). Existing content that no longer sums to the new meter stays editable but is flagged.`
              : "Set a time signature change."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4 py-4">
          <div className="flex flex-col gap-2">
            <Label>Numerator</Label>
            <Select value={String(numerator)} onValueChange={(v) => setNumerator(Number(v))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {numerators.map((n) => (
                  <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label>Denominator</Label>
            <Select value={String(denominator)} onValueChange={(v) => setDenominator(Number(v))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {denominators.map((d) => (
                  <SelectItem key={d} value={String(d)}>{d}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex flex-col gap-2 pb-4">
          <Label>Label style</Label>
          <div className="flex gap-2">
            <Toggle variant="outline" aria-label="Italic" pressed={italic} onPressedChange={setItalic} className="italic">
              <Italic className="h-4 w-4" /> Italic
            </Toggle>
            <Toggle variant="outline" aria-label="Bold" pressed={bold} onPressedChange={setBold} className="font-bold">
              <Bold className="h-4 w-4" /> Bold
            </Toggle>
          </div>
        </div>
        <DialogFooter className="flex-row justify-between sm:justify-between">
          <Button
            variant="ghost"
            onClick={onClear}
            disabled={!currentTimeSignatureChange}
            className="text-destructive"
          >
            Remove
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={() => onConfirm({ numerator, denominator, italic, bold })}>Apply</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
