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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { KeyChange, TonicMode } from "@/src/model"
import { resolveChangeLabelStyle } from "@/src/model/accessors"

interface KeyChangeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  measureIndex: number | null
  barNumber: number | null
  currentKeyChange: KeyChange | null   // existing Measure.keyChange at the target measure
  effectiveTonicMode: TonicMode        // tonic mode in effect at the target measure (seeds the selector when there's no existing change)
  onConfirm: (keyName: string, tonicMode: TonicMode, style: { italic: boolean; bold: boolean }) => void
  onClear: () => void
}

// Keys supported by nameToKeySignature (NAME_TO_KEY_SIGNATURE).
const keys = ["C", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B"]
// v1 implements "do" and "la"; other tonic modes are reserved.
const tonicModes: { value: TonicMode; label: string }[] = [
  { value: "do", label: "Do = (major)" },
  { value: "la", label: "La = (minor)" },
]

export function KeyChangeDialog({
  open,
  onOpenChange,
  measureIndex,
  barNumber,
  currentKeyChange,
  effectiveTonicMode,
  onConfirm,
  onClear,
}: KeyChangeDialogProps) {
  const [keyName, setKeyName] = useState<string>(currentKeyChange?.key ?? "C")
  const [mode, setMode] = useState<TonicMode>(currentKeyChange?.tonicMode ?? effectiveTonicMode)
  const [italic, setItalic] = useState<boolean>(resolveChangeLabelStyle("key", currentKeyChange).italic)
  const [bold, setBold] = useState<boolean>(resolveChangeLabelStyle("key", currentKeyChange).bold)

  // Re-seed the selectors each time the dialog opens for a (possibly different) measure.
  useEffect(() => {
    if (open) {
      setKeyName(currentKeyChange?.key ?? "C")
      setMode(currentKeyChange?.tonicMode ?? effectiveTonicMode)
      const style = resolveChangeLabelStyle("key", currentKeyChange)
      setItalic(style.italic)
      setBold(style.bold)
    }
  }, [open, currentKeyChange, effectiveTonicMode])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Key Change</DialogTitle>
          <DialogDescription>
            {measureIndex !== null
              ? `Set the key change at bar ${barNumber}. It is stored on the measure (not as an annotation).`
              : "Set a key change."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4 py-4">
          <div className="flex flex-col gap-2">
            <Label>New key (tonic)</Label>
            <Select value={keyName} onValueChange={setKeyName}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {keys.map((k) => (
                  <SelectItem key={k} value={k}>{k}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label>Tonic mode</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as TonicMode)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {tonicModes.map((m) => (
                  <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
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
            disabled={!currentKeyChange}
            className="text-destructive"
          >
            Remove
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={() => onConfirm(keyName, mode, { italic, bold })}>Apply</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
