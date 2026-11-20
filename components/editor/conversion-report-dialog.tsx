"use client"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

interface ConversionReportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  summary: string          // "Imported 4 parts, 11 bars."
  lines: string[]
}

// Shown after an import that dropped, rounded, respelled or guessed something.
// No actions: the score is already in place, and Undo can't help (the import is not an edit).
export function ConversionReportDialog({ open, onOpenChange, summary, lines }: ConversionReportDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import finished</DialogTitle>
          <DialogDescription>{summary} Some things didn&apos;t carry over exactly:</DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {lines.map((line) => <li key={line}>{line}</li>)}
        </ul>
        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
