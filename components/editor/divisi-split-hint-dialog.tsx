"use client"

import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import type { Score } from "@/src/model"
import { extractedPartName, partById, type DivisiSplitCandidate } from "@/src/model/accessors"

// Shown once after File → Import MusicXML when a part looks like two parts sharing one
// staff (spec §3.19). It points at Extract divisi and can open it pre-filled.

interface DivisiSplitHintDialogProps {
  score: Score
  candidates: DivisiSplitCandidate[] | null
  onExtractNow: () => void
  onNotNow: () => void
}

export function DivisiSplitHintDialog({ score, candidates, onExtractNow, onNotNow }: DivisiSplitHintDialogProps) {
  if (!candidates || candidates.length === 0) return null

  const targetLabel = (candidate: DivisiSplitCandidate) =>
    candidate.target.kind === "part"
      ? partById(score, candidate.target.partId)?.name ?? "?"
      : `new part “${extractedPartName(score, candidate.sourcePartId)}”`

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onNotNow() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Split stacked parts?</DialogTitle>
          <DialogDescription>
            Some parts hold two parts on one staff: most of their notes carry a second pitch.
            Fonata can move the lowest pitch of each one to another part.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-1 text-sm">
          {candidates.map((candidate) => (
            <li key={candidate.sourcePartId}>
              <strong>{partById(score, candidate.sourcePartId)?.name}</strong> → {targetLabel(candidate)}
            </li>
          ))}
        </ul>

        <p className="text-sm text-muted-foreground">
          You can do this any time from the voice panel: <strong>⋯</strong> next to a part → <strong>Extract divisi…</strong>
        </p>

        <DialogFooter>
          <Button variant="outline" onClick={onNotNow}>Not now</Button>
          <Button onClick={onExtractNow}>Extract now</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
