"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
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
import { MAX_MEASURES_PER_ROW, MAX_TEMPO } from "@/src/model/constants"
import type { NewScoreSettings } from "@/src/model/mutations"
import { PickupControl } from "./pickup-control"

interface NewScoreDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreateScore: (settings: NewScoreSettings) => void
}

export type { NewScoreSettings }

const keys = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
const timeSignatures = ["2/4", "3/4", "4/4", "6/8"]

export function NewScoreDialog({
  open,
  onOpenChange,
  onCreateScore,
}: NewScoreDialogProps) {
  const [settings, setSettings] = useState<NewScoreSettings>({
    title: "Untitled Score",
    subtitle: "",
    composer: "",
    composerLabel: "",
    lyricist: "",
    arranger: "",
    footerText: "",
    key: "C",
    tonicMode: "do",
    timeSignature: "4/4",
    tempoBpm: 120,
    voiceCount: 4,
    measuresPerRow: 4,
    pickupBeats: null,
  })

  const [timeSignatureNumerator, timeSignatureDenominator] = settings.timeSignature.split("/").map(Number)
  const newScoreTimeSignature = { numerator: timeSignatureNumerator, denominator: timeSignatureDenominator }

  const handleCreate = () => {
    onCreateScore(settings)
    setSettings({
      title: "Untitled Score",
      subtitle: "",
      composer: "",
      composerLabel: "",
      lyricist: "",
      arranger: "",
      footerText: "",
      key: "C",
      tonicMode: "do",
      timeSignature: "4/4",
      tempoBpm: 120,
      voiceCount: 4,
      measuresPerRow: 4,
      pickupBeats: null,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New Score</DialogTitle>
          <DialogDescription>
            Set up your new not angka score. You can change these settings later.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 py-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              value={settings.title}
              onChange={(e) =>
                setSettings({ ...settings, title: e.target.value })
              }
              placeholder="Enter score title"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="subtitle">Subtitle</Label>
              <Input
                id="subtitle"
                value={settings.subtitle}
                onChange={(e) =>
                  setSettings({ ...settings, subtitle: e.target.value })
                }
                placeholder="Optional"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="composer">Composer</Label>
              <Input
                id="composer"
                value={settings.composer}
                onChange={(e) =>
                  setSettings({ ...settings, composer: e.target.value })
                }
                placeholder="Optional"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="lyricist">Lyricist</Label>
              <Input
                id="lyricist"
                value={settings.lyricist}
                onChange={(e) =>
                  setSettings({ ...settings, lyricist: e.target.value })
                }
                placeholder="Optional"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="arranger">Arranger</Label>
              <Input
                id="arranger"
                value={settings.arranger}
                onChange={(e) =>
                  setSettings({ ...settings, arranger: e.target.value })
                }
                placeholder="Optional"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Key (Do =)</Label>
              <Select
                value={settings.key}
                onValueChange={(value) =>
                  setSettings({ ...settings, key: value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {keys.map((key) => (
                    <SelectItem key={key} value={key}>
                      {key}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Time Signature</Label>
              <Select
                value={settings.timeSignature}
                onValueChange={(value) => {
                  // Drop a pickup that no longer fits inside the new meter's bar.
                  const [numerator] = value.split("/").map(Number)
                  const pickupBeats =
                    settings.pickupBeats !== null && settings.pickupBeats >= numerator ? null : settings.pickupBeats
                  setSettings({ ...settings, timeSignature: value, pickupBeats })
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {timeSignatures.map((ts) => (
                    <SelectItem key={ts} value={ts}>
                      {ts}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="tempo">Tempo (BPM)</Label>
              <Input
                id="tempo"
                type="number"
                value={settings.tempoBpm}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    tempoBpm: parseInt(e.target.value) || 120,
                  })
                }
                min={20}
                max={MAX_TEMPO}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Number of Voices</Label>
              <Select
                value={settings.voiceCount.toString()}
                onValueChange={(value) =>
                  setSettings({ ...settings, voiceCount: parseInt(value) })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <SelectItem key={n} value={n.toString()}>
                      {n === 1
                        ? "1 (Melody)"
                        : n === 2
                        ? "2 (SA or TB)"
                        : n === 4
                        ? "4 (SATB)"
                        : n.toString()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="measuresPerRow">Measures per Row</Label>
              <Input
                id="measuresPerRow"
                type="number"
                value={settings.measuresPerRow}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    measuresPerRow: parseInt(e.target.value) || 4,
                  })
                }
                min={1}
                max={MAX_MEASURES_PER_ROW}
              />
            </div>
          </div>
          <PickupControl
            idPrefix="new-score"
            beats={settings.pickupBeats}
            timeSignature={newScoreTimeSignature}
            onChange={(pickupBeats) => setSettings({ ...settings, pickupBeats })}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreate}>Create Score</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
