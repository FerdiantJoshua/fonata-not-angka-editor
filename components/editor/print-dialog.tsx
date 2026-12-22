"use client"

import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import type { PdfPrefs } from "@/src/io/pdf-prefs"

type ToggleField = Exclude<keyof PdfPrefs, "customLayout">

const TOGGLES: { field: ToggleField; label: string }[] = [
  { field: "stretchRows", label: "Stretch rows to the page width" },
  { field: "alignBarlines", label: "Line up barlines" },
  { field: "verseNumbers", label: "Verse numbers" },
  { field: "hidePartLabels", label: "Hide part labels" },
  { field: "keyTempoOneLine", label: "Key and tempo on one line" },
  { field: "fillPageHeight", label: "Fill page height" },
]

interface PrintDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  savedPrefs: PdfPrefs
  onPrint: (prefs: PdfPrefs) => void   // saves the settings and closes the dialog
}

export function PrintDialog({ open, onOpenChange, savedPrefs, onPrint }: PrintDialogProps) {
  const [prefs, setPrefs] = useState(savedPrefs)
  // The browser's print starts only after the dialog has unmounted: an open dialog locks
  // body scrolling, which can cut the output to one page.
  const printAfterCloseRef = useRef(false)

  useEffect(() => {
    if (open) setPrefs(savedPrefs)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleCloseAutoFocus = () => {
    if (!printAfterCloseRef.current) return
    printAfterCloseRef.current = false
    requestAnimationFrame(() => window.print())
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Keys stay in the dialog: the score's window shortcuts would swallow Space and Enter. */}
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={handleCloseAutoFocus} onKeyDown={(event) => event.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>Print / Export PDF</DialogTitle>
          <DialogDescription>
            Choose “Save as PDF” in the next window for a PDF. The settings here affect only the printout.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="print-custom-layout" className="font-semibold">Custom layout</Label>
            <Switch
              id="print-custom-layout"
              checked={prefs.customLayout}
              onCheckedChange={(checked) => setPrefs({ ...prefs, customLayout: checked })}
            />
          </div>
          <div className="flex flex-col gap-3 border-l border-border pl-4">
            {TOGGLES.map(({ field, label }) => (
              <div key={field} className="flex items-center justify-between gap-4">
                <Label htmlFor={`print-${field}`} className={prefs.customLayout ? undefined : "text-muted-foreground"}>{label}</Label>
                <Switch
                  id={`print-${field}`}
                  checked={prefs[field]}
                  disabled={!prefs.customLayout}
                  onCheckedChange={(checked) => setPrefs({ ...prefs, [field]: checked })}
                />
              </div>
            ))}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => { printAfterCloseRef.current = true; onPrint(prefs) }}>Print</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
