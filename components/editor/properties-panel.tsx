"use client"

import { useState, useEffect, useRef } from "react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"

const SLIDER_DEBOUNCE_MS = 200   // delay before a dragged display-setting slider writes to the score

// Slider that follows the thumb instantly but writes to the score only after the drag settles
// (and on release), so dragging doesn't re-lay-out the whole score on every tick.
function DebouncedSlider({ value, onCommit, min, max, step, className }: {
  value: number; onCommit: (v: number) => void; min: number; max: number; step: number; className?: string
}) {
  const [local, setLocal] = useState(value)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<number | null>(null)
  useEffect(() => { setLocal(value) }, [value])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const flush = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (pending.current !== null) { onCommit(pending.current); pending.current = null }
  }
  return (
    <Slider
      value={[local]}
      onValueChange={([v]) => {
        setLocal(v)
        pending.current = v
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(flush, SLIDER_DEBOUNCE_MS)
      }}
      onValueCommit={flush}
      min={min} max={max} step={step} className={className}
    />
  )
}
import { Switch } from "@/components/ui/switch"
import { ChevronRight, Music2, FileText, LayoutTemplate, Printer, Ruler, SlidersHorizontal, Type, MousePointer2 } from "lucide-react"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { keySignatureToName, nameToKeySignature, SELECTABLE_TONIC_MODES, tonicModeLabel, tonicNameInMode } from "@/src/model"
import { REHEARSAL_TEXT_MAX_LENGTH } from "@/src/model/mutations"
import type { Score, ScoreDisplaySettings, PrintFinishingField, TonicMode, PageSize, Duration, Accidental, ArticulationMark, Annotation, Slur, MeasureProperty, BarlineType, Volta } from "@/src/model"
import { NAVIGATION_TEMPLATES, resolveLyricFontSize, ROW_SPACING_MAX, LYRIC_SYLLABLE_MARGIN_MAX, TITLE_CREDIT_GAP_MAX } from "@/src/model"
import { displayBarNumber, effectiveTimeSignatures, lengthToPickupBeats, pickupBeatsToLength } from "@/src/model/accessors"
import { shortcutLabel } from "@/src/lib/platform"
import { PickupControl } from "./pickup-control"
import { FermataIcon } from "./music-icons"

type PanelMode = "none" | "score" | "note" | "slur" | "annotation" | "measure" | "volta"

const BARLINE_TYPE_LABELS: Record<BarlineType, string> = {
  normal: "Normal",
  double: "Double",
  final: "Final",
  heavy: "Heavy",
  "double-heavy": "Double heavy",
}

const TEXT_ANNOTATION_PRESETS = ["cresc.", "decresc.", "a tempo", "rit.", "unis.", "div."]
const ANNOTATION_TYPE_LABELS: Record<Annotation["type"], string> = {
  dynamic: "Dynamic",
  text: "Text",
  modulationCue: "Modulation cue",
  tempoChange: "Tempo change (♩=)",
  hairpin: "Hairpin",
  navigation: "Navigation mark",
  rehearsal: "Rehearsal mark",
}

interface NoteProperties {
  type?: "note" | "rest" | "dot"
  degree: number | null
  duration: Duration
  octave: number
  accidental: Accidental | null
  articulations: ArticulationMark[]
  tied: boolean
  voiceLine?: number          // cursor's voice line (divisi)
  voiceLineCount?: number
  linePitches?: { degree: number; octave: number; accidental: Accidental | null }[]   // index 0 = line 1
}

interface PropertiesPanelProps {
  mode: PanelMode
  score: Score
  zoom: number
  noteProperties?: NoteProperties
  onScoreChange: (patch: Partial<Score>) => void
  onDisplaySettingsChange: (patch: Partial<ScoreDisplaySettings>) => void
  onZoomChange: (zoom: number) => void
  onNotePropertyChange: (property: string, value: unknown) => void
  onVoiceLineSelect?: (line: number) => void
  onVoiceLineRemove?: (line: number) => void
  onRemoveSlur?: () => void
  selectedSlur?: Slur | null
  onSlurDirectionChange?: (direction: "above" | "below") => void
  selectedMeasureIndex?: number | null
  measureHasLineBreak?: boolean
  measurePageBreak?: boolean
  measureNavigationValue?: string | null
  onToggleMeasureLineBreak?: () => void
  onToggleMeasurePageBreak?: () => void
  onSetMeasureNavigation?: (value: string) => void
  onClearMeasureNavigation?: () => void
  measureProperty?: MeasureProperty | null
  onSetMeasureRepeatStart?: (value: boolean) => void
  onSetMeasureRepeatEnd?: (value: boolean) => void
  onSetMeasureRepetitionCount?: (value: number | null) => void
  onSetMeasureBarline?: (value: BarlineType) => void
  onSetMeasurePartialLength?: (length: { numerator: number; denominator: number } | null) => void
  selectedVolta?: Volta | null
  onVoltaTextChange?: (text: string) => void
  onVoltaRangeChange?: (startIndex: number, endIndex: number) => void
  onRemoveVolta?: () => void
  measureCount?: number
  selectedAnnotation?: Annotation | null
  onAnnotationValueChange?: (value: string) => void
  onAnnotationItalicToggle?: () => void
  onAnnotationBoldToggle?: () => void
  onAnnotationDelete?: () => void
  isCollapsed: boolean
  onToggleCollapse: () => void
}

const keys = ["C", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B"]
const timeSignatures = ["2/4", "3/4", "4/4", "5/4", "6/8", "9/8", "12/8"]
const pageSizes: PageSize[] = ["A4", "Letter", "A3"]

// Credit fields grow by line count. No resize handle.
const CREDIT_TEXTAREA_CLASS = "min-h-0 resize-none px-3 py-1.5"
function creditRows(credit: string | null): number {
  return Math.max(1, (credit ?? "").split("\n").length)
}

export function PropertiesPanel({
  mode,
  score,
  zoom,
  noteProperties,
  onScoreChange,
  onDisplaySettingsChange,
  onZoomChange,
  onNotePropertyChange,
  onVoiceLineSelect,
  onVoiceLineRemove,
  onRemoveSlur,
  selectedSlur,
  onSlurDirectionChange,
  selectedMeasureIndex,
  measureHasLineBreak,
  measurePageBreak,
  measureNavigationValue,
  onToggleMeasureLineBreak,
  onToggleMeasurePageBreak,
  onSetMeasureNavigation,
  onClearMeasureNavigation,
  measureProperty,
  onSetMeasureRepeatStart,
  onSetMeasureRepeatEnd,
  onSetMeasureRepetitionCount,
  onSetMeasureBarline,
  onSetMeasurePartialLength,
  selectedVolta,
  onVoltaTextChange,
  onVoltaRangeChange,
  onRemoveVolta,
  measureCount,
  selectedAnnotation,
  onAnnotationValueChange,
  onAnnotationItalicToggle,
  onAnnotationBoldToggle,
  onAnnotationDelete,
  isCollapsed,
  onToggleCollapse,
}: PropertiesPanelProps) {
  // Kept here, not in the form: the form unmounts each time a note is selected.
  const [openSections, setOpenSections] = useState(["info", "music"])
  if (isCollapsed) {
    return (
      <div className="flex w-10 flex-col items-center border-l border-border bg-sidebar py-3 screen-only">
        <Button
          variant="ghost"
          className="h-auto w-8 flex-col gap-1 px-0 py-1.5"
          onClick={onToggleCollapse}
          aria-label="Show properties"
          title="Show properties"
        >
          <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
          <ChevronRight className="h-4 w-4 rotate-180" />
        </Button>
      </div>
    )
  }

  return (
    <div className="flex w-72 flex-col border-l border-border bg-sidebar panel-transition">
      {/* Header */}
      <div className="flex h-10 items-center justify-between border-b border-sidebar-border px-3">
        <div className="flex items-center gap-2">
          {mode === "score" ? (
            <FileText className="h-4 w-4 text-muted-foreground" />
          ) : mode === "note" ? (
            <Music2 className="h-4 w-4 text-muted-foreground" />
          ) : mode === "none" ? (
            <MousePointer2 className="h-4 w-4 text-muted-foreground" />
          ) : (
            <Type className="h-4 w-4 text-muted-foreground" />
          )}
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {mode === "score" ? "Score Settings" : mode === "note" ? "Note Properties" : mode === "slur" ? "Slur" : mode === "measure" ? "Measure" : mode === "volta" ? "Volta" : mode === "none" ? "Nothing Selected" : "Annotation"}
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onToggleCollapse}
          aria-label="Hide properties"
          title="Hide properties"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {mode === "score" && (
          <ScoreSettingsForm
            score={score}
            zoom={zoom}
            openSections={openSections}
            onOpenSectionsChange={setOpenSections}
            onChange={onScoreChange}
            onDisplayChange={onDisplaySettingsChange}
            onZoomChange={onZoomChange}
          />
        )}
        {mode === "note" && noteProperties && (
          <NotePropertiesForm
            properties={noteProperties}
            onChange={onNotePropertyChange}
            onVoiceLineSelect={onVoiceLineSelect}
            onVoiceLineRemove={onVoiceLineRemove}
            onRemoveSlur={onRemoveSlur}
          />
        )}
        {mode === "annotation" && (
          <AnnotationForm
            annotation={selectedAnnotation ?? null}
            onValueChange={onAnnotationValueChange}
            onItalicToggle={onAnnotationItalicToggle}
            onBoldToggle={onAnnotationBoldToggle}
            onDelete={onAnnotationDelete}
          />
        )}
        {mode === "slur" && (
          <SlurForm
            slur={selectedSlur ?? null}
            onDirectionChange={onSlurDirectionChange}
            onRemove={onRemoveSlur}
          />
        )}
        {mode === "measure" && (
          <MeasureForm
            key={selectedMeasureIndex ?? "none"}
            measureIndex={selectedMeasureIndex ?? null}
            barNumber={selectedMeasureIndex !== null && selectedMeasureIndex !== undefined ? displayBarNumber(score, selectedMeasureIndex) : null}
            hasLineBreak={measureHasLineBreak ?? false}
            hasPageBreak={measurePageBreak ?? false}
            navigationValue={measureNavigationValue ?? null}
            onToggleLineBreak={onToggleMeasureLineBreak}
            onTogglePageBreak={onToggleMeasurePageBreak}
            onSetNavigation={onSetMeasureNavigation}
            onClearNavigation={onClearMeasureNavigation}
            measureProperty={measureProperty ?? null}
            onSetRepeatStart={onSetMeasureRepeatStart}
            onSetRepeatEnd={onSetMeasureRepeatEnd}
            onSetRepetitionCount={onSetMeasureRepetitionCount}
            onSetBarlineEnd={onSetMeasureBarline}
            timeSignature={selectedMeasureIndex != null ? effectiveTimeSignatures(score)[selectedMeasureIndex] ?? score.timeSignature : score.timeSignature}
            onSetPartialLength={onSetMeasurePartialLength}
          />
        )}
        {mode === "volta" && (
          <VoltaForm
            key={selectedVolta?.id ?? "none"}
            volta={selectedVolta ?? null}
            measureCount={measureCount ?? 0}
            barNumberOffset={displayBarNumber(score, 0)}
            onTextChange={onVoltaTextChange}
            onRangeChange={onVoltaRangeChange}
            onRemove={onRemoveVolta}
          />
        )}
        {mode === "none" && (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <MousePointer2 className="h-5 w-5 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">
              Click a note, header, or annotation to see its properties here.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

const PRINT_FINISHING_GROUPS: { title: string; settings: { field: PrintFinishingField; label: string; hint?: string }[] }[] = [
  { title: "Rows", settings: [
    { field: "stretchRows", label: "Stretch rows to the page width", hint: "Notes shift sideways as you type" },
    { field: "alignBarlines", label: "Line up barlines", hint: "For rows with the same number of bars" },
    { field: "fillPageHeight", label: "Fill page height", hint: "Spreads the rows. Page view only" },
  ] },
  { title: "Labels & header", settings: [
    { field: "showVerseNumbers", label: "Verse numbers", hint: "On rows with two or more verses" },
    { field: "hidePartLabels", label: "Hide part labels" },
    { field: "keyTempoOneLine", label: "Key and tempo on one line" },
  ] },
]
const PRINT_FINISHING_FIELDS = PRINT_FINISHING_GROUPS.flatMap((group) => group.settings.map((setting) => setting.field))
const allFinishing = (on: boolean): Partial<ScoreDisplaySettings> =>
  Object.fromEntries(PRINT_FINISHING_FIELDS.map((field) => [field, on]))

function ScoreSettingsForm({
  score,
  zoom,
  openSections,
  onOpenSectionsChange,
  onChange,
  onDisplayChange,
  onZoomChange,
}: {
  score: Score
  zoom: number
  openSections: string[]
  onOpenSectionsChange: (sections: string[]) => void
  onChange: (patch: Partial<Score>) => void
  onDisplayChange: (patch: Partial<ScoreDisplaySettings>) => void
  onZoomChange: (zoom: number) => void
}) {
  const displaySettings = score.displaySettings
  const margins = displaySettings.margins
  const finishingOn = PRINT_FINISHING_FIELDS.filter((field) => displaySettings[field]).length
  const currentKey = keySignatureToName(score.keySignature)
  const tonicMode = score.tonicMode
  // List a reserved mode (not Do/La) too when the file carries one, so the select never shows blank.
  const tonicModeOptions = SELECTABLE_TONIC_MODES.includes(tonicMode)
    ? SELECTABLE_TONIC_MODES
    : [...SELECTABLE_TONIC_MODES, tonicMode]
  const currentTimeSignature = `${score.timeSignature.numerator}/${score.timeSignature.denominator}`

  return (
    <>
          {/* Zoom changes only the view. It isn't saved with the score or printed. */}
          <div className="flex flex-col gap-2 border-b border-sidebar-border px-3 py-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs text-muted-foreground">Zoom</Label>
              <span className="text-xs text-muted-foreground">{Math.round(zoom * 100)}%</span>
            </div>
            <Slider
              value={[zoom]}
              onValueChange={([v]) => onZoomChange(v)}
              min={0.5}
              max={2}
              step={0.1}
              className="w-full"
            />
          </div>
    <Accordion type="multiple" value={openSections} onValueChange={onOpenSectionsChange} className="w-full">
      {/* Title, credits, footer */}
      <AccordionItem value="info" className="border-b-0">
        <AccordionTrigger className="px-3 py-2 text-xs hover:no-underline">
          <span className="flex items-center gap-2">
            <FileText className="h-3.5 w-3.5" />
            Score Info
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-3 pb-3">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="title" className="text-xs text-muted-foreground">Title</Label>
              <Input
                id="title"
                value={score.title}
                onChange={(e) => onChange({ title: e.target.value })}
                placeholder="Untitled Score"
                className="h-8"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="subtitle" className="text-xs text-muted-foreground">Subtitle</Label>
              <Input
                id="subtitle"
                value={score.subtitle ?? ""}
                onChange={(e) => onChange({ subtitle: e.target.value })}
                placeholder="(versi 2024)"
                className="h-8"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="lyricist" className="text-xs text-muted-foreground">Lyricist (left)</Label>
              <Textarea
                id="lyricist"
                value={score.lyricist ?? ""}
                onChange={(e) => onChange({ lyricist: e.target.value })}
                rows={creditRows(score.lyricist)}
                placeholder="Words by..."
                className={CREDIT_TEXTAREA_CLASS}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="composer" className="text-xs text-muted-foreground">Composer (right)</Label>
              <Textarea
                id="composer"
                value={score.composer ?? ""}
                onChange={(e) => onChange({ composer: e.target.value })}
                rows={creditRows(score.composer)}
                placeholder="NAME"
                className={CREDIT_TEXTAREA_CLASS}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="arranger" className="text-xs text-muted-foreground">Arranger (right, below)</Label>
              <Textarea
                id="arranger"
                value={score.arranger ?? ""}
                onChange={(e) => onChange({ arranger: e.target.value })}
                rows={creditRows(score.arranger)}
                placeholder="SATB & Piano by..."
                className={CREDIT_TEXTAREA_CLASS}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="footer" className="text-xs text-muted-foreground">Footer Text</Label>
              <Input
                id="footer"
                value={score.footerText ?? ""}
                onChange={(e) => onChange({ footerText: e.target.value })}
                placeholder="Fonata Choir"
                className="h-8"
              />
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* Key, meter, tempo */}
      <AccordionItem value="music" className="border-b-0">
        <AccordionTrigger className="px-3 py-2 text-xs hover:no-underline">
          <span className="flex items-center gap-2">
            <Music2 className="h-3.5 w-3.5" />
            Music
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-3 pb-3">
          <div className="flex flex-col gap-3">
            <div className="flex gap-2">
              {/* Mode changes only the label. The key signature stays: Do = G ↔ La = E. */}
              <div className="flex flex-1 flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Tonic Mode</Label>
                <Select
                  value={tonicMode}
                  onValueChange={(v) => onChange({ tonicMode: v as TonicMode })}
                >
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {tonicModeOptions.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m === "do" ? "Do (major)" : m === "la" ? "La (minor)" : tonicModeLabel(m)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-1 flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Key ({tonicModeLabel(tonicMode)} =)</Label>
                <Select
                  value={currentKey}
                  onValueChange={(v) => onChange({ keySignature: nameToKeySignature(v) })}
                >
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {/* Item value = the major tonic (what KeySignature maps from). Item label = the tonic in this mode. */}
                    {keys.map((k) => <SelectItem key={k} value={k}>{tonicNameInMode(k, tonicMode)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex gap-2">
              <div className="flex flex-1 flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Time Sig.</Label>
                <Select
                  value={currentTimeSignature}
                  onValueChange={(v) => {
                    const [numerator, denominator] = v.split("/").map(Number)
                    onChange({ timeSignature: { numerator, denominator } })
                  }}
                >
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {timeSignatures.map((ts) => <SelectItem key={ts} value={ts}>{ts}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              {/* Empty spacer: keeps Time Sig. at half width, like the fields above. */}
              <div className="flex-1" />
            </div>
            <div className="flex gap-2">
              <div className="flex flex-1 flex-col gap-1">
                <Label htmlFor="tempo" className="text-xs text-muted-foreground">Tempo (BPM)</Label>
                <Input
                  id="tempo"
                  type="number"
                  value={score.tempo.bpm}
                  onChange={(e) => onChange({ tempo: { ...score.tempo, bpm: parseInt(e.target.value) || 120 } })}
                  className="h-8"
                  min={20}
                  max={300}
                />
              </div>
              <div className="flex flex-1 flex-col gap-1">
                <Label htmlFor="tempoLabel" className="text-xs text-muted-foreground">Label</Label>
                <Input
                  id="tempoLabel"
                  value={score.tempo.label ?? ""}
                  onChange={(e) => onChange({ tempo: { ...score.tempo, label: e.target.value } })}
                  placeholder="Tenderly"
                  className="h-8"
                />
              </div>
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* How big and how far apart things are */}
      <AccordionItem value="spacing" className="border-b-0">
        <AccordionTrigger className="px-3 py-2 text-xs hover:no-underline">
          <span className="flex items-center gap-2">
            <Ruler className="h-3.5 w-3.5" />
            Size & Spacing
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-3 pb-3">
          <div className="flex flex-col gap-4">
            {/* Font Size */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Font Size</Label>
                <span className="text-xs text-muted-foreground">{displaySettings.fontSize}px</span>
              </div>
              <DebouncedSlider value={displaySettings.fontSize} onCommit={(v) => onDisplayChange({ fontSize: v })} min={12} max={28} step={1} className="w-full" />
            </div>

            {/* Lyric Size — null = follow the score font */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="followScoreFont" className="text-xs text-muted-foreground">Lyric size: follow score font</Label>
                <Switch
                  id="followScoreFont"
                  checked={displaySettings.lyricFontSize === null}
                  onCheckedChange={(checked) =>
                    onDisplayChange({ lyricFontSize: checked ? null : Math.round(resolveLyricFontSize(displaySettings)) })
                  }
                />
              </div>
              {displaySettings.lyricFontSize !== null && (
                <>
                  <div className="flex items-center justify-between">
                    <Label className="text-xs text-muted-foreground">Lyric Size</Label>
                    <span className="text-xs text-muted-foreground">{displaySettings.lyricFontSize}px</span>
                  </div>
                  <DebouncedSlider value={displaySettings.lyricFontSize} onCommit={(v) => onDisplayChange({ lyricFontSize: v })} min={8} max={28} step={1} className="w-full" />
                </>
              )}
            </div>

            {/* Syllable Gap — min clearance each side of a lyric syllable */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Syllable Gap</Label>
                <span className="text-xs text-muted-foreground">{displaySettings.lyricSyllableMargin}px</span>
              </div>
              <DebouncedSlider value={displaySettings.lyricSyllableMargin} onCommit={(v) => onDisplayChange({ lyricSyllableMargin: v })} min={0} max={LYRIC_SYLLABLE_MARGIN_MAX} step={0.5} className="w-full" />
            </div>

            {/* Row Spacing — gap between system rows only */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Row Spacing</Label>
                <span className="text-xs text-muted-foreground">{displaySettings.rowSpacing}px</span>
              </div>
              <DebouncedSlider value={displaySettings.rowSpacing} onCommit={(v) => onDisplayChange({ rowSpacing: v })} min={0} max={ROW_SPACING_MAX} step={2} className="w-full" />
            </div>

            {/* Line Spacing */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Line Spacing</Label>
                <span className="text-xs text-muted-foreground">{displaySettings.lineSpacing}px</span>
              </div>
              <DebouncedSlider value={displaySettings.lineSpacing} onCommit={(v) => onDisplayChange({ lineSpacing: v })} min={0} max={30} step={2} className="w-full" />
            </div>

            {/* Voice Row Height */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Voice Row Height</Label>
                <span className="text-xs text-muted-foreground">{displaySettings.voiceRowHeight}px</span>
              </div>
              <DebouncedSlider value={displaySettings.voiceRowHeight} onCommit={(v) => onDisplayChange({ voiceRowHeight: v })} min={24} max={60} step={2} className="w-full" />
            </div>

            {/* Title–Credits Gap — extra space between title/subtitle and the credit lines */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Title–Credits Gap</Label>
                <span className="text-xs text-muted-foreground">{displaySettings.titleCreditGap}px</span>
              </div>
              <DebouncedSlider value={displaySettings.titleCreditGap} onCommit={(v) => onDisplayChange({ titleCreditGap: v })} min={0} max={TITLE_CREDIT_GAP_MAX} step={2} className="w-full" />
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* The page, how many bars go on a row, and what is shown */}
      <AccordionItem value="page" className="border-b-0">
        <AccordionTrigger className="px-3 py-2 text-xs hover:no-underline">
          <span className="flex items-center gap-2">
            <LayoutTemplate className="h-3.5 w-3.5" />
            Page & Rows
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-3 pb-3">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <Label htmlFor="measuresPerRow" className="text-xs text-muted-foreground">Measures per row</Label>
              <Input
                id="measuresPerRow"
                type="number"
                value={score.measuresPerRow}
                onChange={(e) => onChange({ measuresPerRow: parseInt(e.target.value) || 4 })}
                className="h-8"
                min={2}
                max={8}
              />
            </div>

            {/* Page Size */}
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-muted-foreground">Page Size</Label>
              <Select
                value={displaySettings.pageSize}
                onValueChange={(v) => onDisplayChange({ pageSize: v as PageSize })}
              >
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {pageSizes.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            {/* Margins */}
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Margin L</Label>
                <Input
                  type="number"
                  value={margins.left}
                  onChange={(e) => onDisplayChange({ margins: { ...margins, left: parseInt(e.target.value) || 15 } })}
                  className="h-7 text-xs"
                  min={10}
                  max={100}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Margin R</Label>
                <Input
                  type="number"
                  value={margins.right}
                  onChange={(e) => onDisplayChange({ margins: { ...margins, right: parseInt(e.target.value) || 15 } })}
                  className="h-7 text-xs"
                  min={10}
                  max={100}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Margin T</Label>
                <Input
                  type="number"
                  value={margins.top}
                  onChange={(e) => onDisplayChange({ margins: { ...margins, top: parseInt(e.target.value) || 15 } })}
                  className="h-7 text-xs"
                  min={10}
                  max={100}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Margin B</Label>
                <Input
                  type="number"
                  value={margins.bottom}
                  onChange={(e) => onDisplayChange({ margins: { ...margins, bottom: parseInt(e.target.value) || 15 } })}
                  className="h-7 text-xs"
                  min={10}
                  max={100}
                />
              </div>
            </div>

            {/* Voice Label Width */}
            <div className="flex flex-col gap-1">
              <Label className="text-xs text-muted-foreground">Voice Label Width</Label>
              <Input
                type="number"
                value={displaySettings.voiceLabelWidth}
                onChange={(e) => onDisplayChange({ voiceLabelWidth: parseInt(e.target.value) || 28 })}
                className="h-7 text-xs"
                min={20}
                max={60}
              />
            </div>

            <Separator />

            {/* Show Bar Numbers */}
            <div className="flex items-center justify-between">
              <Label htmlFor="showBarNumbers" className="text-xs text-muted-foreground">Show Bar Numbers</Label>
              <Switch
                id="showBarNumbers"
                checked={displaySettings.showBarNumbers}
                onCheckedChange={(checked) => onDisplayChange({ showBarNumbers: checked })}
              />
            </div>

            {/* Show Chords */}
            <div className="flex items-center justify-between">
              <Label htmlFor="showChords" className="text-xs text-muted-foreground">Show Chords</Label>
              <Switch
                id="showChords"
                checked={displaySettings.showChords}
                onCheckedChange={(checked) => onDisplayChange({ showChords: checked })}
              />
            </div>

            {/* Always show every part on the first system */}
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="showAllPartsOnFirstSystem" className="text-xs text-muted-foreground">Always show every part on the first system</Label>
              <Switch
                id="showAllPartsOnFirstSystem"
                checked={displaySettings.showAllPartsOnFirstSystem}
                onCheckedChange={(checked) => onDisplayChange({ showAllPartsOnFirstSystem: checked })}
              />
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* Late-stage polish. Collapsed by default, so it stays out of the way while writing. */}
      <AccordionItem value="finishing" className="border-b-0">
        <AccordionTrigger className="px-3 py-2 text-xs hover:no-underline">
          <span className="flex items-center gap-2">
            <Printer className="h-3.5 w-3.5" />
            Print Finishing
            {finishingOn > 0 && (
              <span className="rounded-full bg-primary/15 px-1.5 text-[10px] font-medium text-primary">{finishingOn} on</span>
            )}
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-3 pb-3">
          <div className="flex flex-col gap-4">
            <p className="text-xs text-muted-foreground">
              Final touches, best left until the notes are done. What you see here is what prints.
            </p>
            {PRINT_FINISHING_GROUPS.map((group) => (
              <div key={group.title} className="flex flex-col gap-2.5">
                <span className="text-xs font-medium">{group.title}</span>
                {group.settings.map(({ field, label, hint }) => (
                  <div key={field} className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                      <Label htmlFor={field} className="text-xs text-muted-foreground">{label}</Label>
                      {hint && <span className="text-[11px] leading-tight text-muted-foreground/80">{hint}</span>}
                    </div>
                    <Switch
                      id={field}
                      checked={displaySettings[field]}
                      onCheckedChange={(checked) => onDisplayChange({ [field]: checked })}
                    />
                  </div>
                ))}
              </div>
            ))}
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => onDisplayChange(allFinishing(finishingOn < PRINT_FINISHING_FIELDS.length))}>
              {finishingOn < PRINT_FINISHING_FIELDS.length ? "Turn all on" : "Turn all off"}
            </Button>
          </div>
        </AccordionContent>
      </AccordionItem>

    </Accordion>
    </>
  )
}

// Text field of a rehearsal mark. Keeps its own draft so the field can be emptied while typing:
//   - a non-empty draft is saved at once,
//   - an empty draft is never saved, and leaving the field restores the mark's text,
//   - a fifth character is refused (maxLength).
function RehearsalTextField({ value, onValueChange }: { value: string; onValueChange?: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor="rehearsal-text" className="text-xs text-muted-foreground">
        Text (1–{REHEARSAL_TEXT_MAX_LENGTH} characters)
      </Label>
      <Input
        id="rehearsal-text"
        value={draft}
        maxLength={REHEARSAL_TEXT_MAX_LENGTH}
        onChange={(e) => {
          const next = e.target.value.slice(0, REHEARSAL_TEXT_MAX_LENGTH)
          setDraft(next)
          if (next !== "") onValueChange?.(next)
        }}
        onBlur={() => { if (draft === "") setDraft(value) }}
        placeholder="A"
        className="h-8"
      />
    </div>
  )
}

function AnnotationForm({
  annotation,
  onValueChange,
  onItalicToggle,
  onBoldToggle,
  onDelete,
}: {
  annotation: Annotation | null
  onValueChange?: (value: string) => void
  onItalicToggle?: () => void
  onBoldToggle?: () => void
  onDelete?: () => void
}) {
  if (!annotation) {
    return (
      <div className="flex flex-col gap-2 p-3 text-xs text-muted-foreground">
        <p>No annotation selected.</p>
        <p>
          In annotation mode (<kbd className="kbd">{shortcutLabel("Ctrl+Alt+K")}</kbd>), navigate with the arrow keys to
          a slot, then place a dynamic from the toolbar palette or add a text annotation. Navigate
          onto an existing annotation to edit it here.
        </p>
      </div>
    )
  }

  const isDynamic = annotation.type === "dynamic"
  const isTempo = annotation.type === "tempoChange"
  const isHairpin = annotation.type === "hairpin"

  // Rehearsal mark: text only (1-4 characters). No presets, no italic / bold.
  if (annotation.type === "rehearsal") {
    return (
      <div className="flex flex-col gap-3 p-3">
        <div className="rounded-md bg-secondary/50 p-3">
          <div className="text-xs text-muted-foreground">Type</div>
          <div className="text-sm font-medium">{ANNOTATION_TYPE_LABELS[annotation.type]}</div>
        </div>
        <RehearsalTextField key={annotation.id} value={annotation.value} onValueChange={onValueChange} />
        <Separator />
        <Button variant="outline" className="text-destructive" onClick={() => onDelete?.()}>
          Delete annotation
        </Button>
      </div>
    )
  }

  if (isHairpin) {
    return (
      <div className="flex flex-col gap-3 p-3">
        <div className="rounded-md bg-secondary/50 p-3">
          <div className="text-xs text-muted-foreground">Type</div>
          <div className="text-sm font-medium">{ANNOTATION_TYPE_LABELS[annotation.type]}</div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">Direction</Label>
          <div className="flex gap-1">
            {([
              { value: "cresc", label: "Cresc. <" },
              { value: "dim", label: "Decresc. >" },
            ] as const).map(({ value, label }) => (
              <button
                key={value}
                onClick={() => onValueChange?.(value)}
                className={cn("toolbar-btn h-7 flex-1 text-xs", annotation.value === value && "active")}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <Separator />

        <Button variant="outline" className="text-destructive" onClick={() => onDelete?.()}>
          Delete annotation
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 p-3">
      {/* Type */}
      <div className="rounded-md bg-secondary/50 p-3">
        <div className="text-xs text-muted-foreground">Type</div>
        <div className="text-sm font-medium">{ANNOTATION_TYPE_LABELS[annotation.type]}</div>
      </div>

      {/* Value */}
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">
          {isTempo ? "Tempo (rendered as ♩=value)" : "Value"}
        </Label>
        <Input
          value={annotation.value}
          onChange={(e) => onValueChange?.(e.target.value)}
          placeholder={isDynamic ? "mf" : isTempo ? "120" : "cresc."}
          className="h-8"
        />
      </div>

      {/* Presets (text-style annotations) */}
      {!isDynamic && !isTempo && (
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs text-muted-foreground">Presets</Label>
          <div className="grid grid-cols-3 gap-1">
            {TEXT_ANNOTATION_PRESETS.map((preset) => (
              <button
                key={preset}
                onClick={() => onValueChange?.(preset)}
                className={cn("toolbar-btn h-7 text-xs", annotation.value === preset && "active")}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Italic — not offered for navigation marks, which force italic false regardless */}
      {!isDynamic && annotation.type !== "navigation" && (
        <div className="flex items-center justify-between">
          <Label htmlFor="ann-italic" className="text-xs text-muted-foreground">Italic</Label>
          <button
            id="ann-italic"
            onClick={() => onItalicToggle?.()}
            className={cn("toolbar-btn h-6 px-2 text-xs", annotation.italic && "active")}
          >
            {annotation.italic ? "On" : "Off"}
          </button>
        </div>
      )}

      {/* Bold — dynamics and navigation marks are always bold, so no control for them */}
      {!isDynamic && annotation.type !== "navigation" && (
        <div className="flex items-center justify-between">
          <Label htmlFor="ann-bold" className="text-xs text-muted-foreground">Bold</Label>
          <button
            id="ann-bold"
            onClick={() => onBoldToggle?.()}
            className={cn("toolbar-btn h-6 px-2 text-xs", annotation.bold && "active")}
          >
            {annotation.bold ? "On" : "Off"}
          </button>
        </div>
      )}

      <Separator />

      <Button variant="outline" className="text-destructive" onClick={() => onDelete?.()}>
        Delete annotation
      </Button>
    </div>
  )
}

function SlurForm({
  slur,
  onDirectionChange,
  onRemove,
}: {
  slur: Slur | null
  onDirectionChange?: (direction: "above" | "below") => void
  onRemove?: () => void
}) {
  if (!slur) {
    return (
      <div className="flex flex-col gap-2 p-3 text-xs text-muted-foreground">
        <p>No slur selected.</p>
        <p>Click a slur arc on the canvas to edit its placement here.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Direction</Label>
        <div className="flex gap-1">
          {(["above", "below"] as const).map((dir) => (
            <button
              key={dir}
              onClick={() => onDirectionChange?.(dir)}
              className={cn("toolbar-btn h-7 flex-1 text-xs capitalize", slur.direction === dir && "active")}
            >
              {dir}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Shortcut: <kbd className="kbd">x</kbd></p>
      </div>

      <Separator />

      <Button variant="outline" className="text-destructive" onClick={() => onRemove?.()}>
        Remove slur
      </Button>
    </div>
  )
}

// Bar number, navigation mark, line/page break, repeat/barline controls. No key/time-signature
// summaries or collapse-to-multi-rest — deliberately out for now.
function MeasureForm({
  measureIndex,
  barNumber,
  hasLineBreak,
  hasPageBreak,
  navigationValue,
  onToggleLineBreak,
  onTogglePageBreak,
  onSetNavigation,
  onClearNavigation,
  measureProperty,
  onSetRepeatStart,
  onSetRepeatEnd,
  onSetRepetitionCount,
  onSetBarlineEnd,
  timeSignature,
  onSetPartialLength,
}: {
  measureIndex: number | null
  barNumber: number | null
  hasLineBreak: boolean
  hasPageBreak: boolean
  navigationValue: string | null
  onToggleLineBreak?: () => void
  onTogglePageBreak?: () => void
  onSetNavigation?: (value: string) => void
  onClearNavigation?: () => void
  measureProperty: MeasureProperty | null
  onSetRepeatStart?: (value: boolean) => void
  onSetRepeatEnd?: (value: boolean) => void
  onSetRepetitionCount?: (value: number | null) => void
  onSetBarlineEnd?: (value: BarlineType) => void
  timeSignature: { numerator: number; denominator: number }
  onSetPartialLength?: (length: { numerator: number; denominator: number } | null) => void
}) {
  if (measureIndex === null) {
    return (
      <div className="flex flex-col gap-2 p-3 text-xs text-muted-foreground">
        <p>No measure selected.</p>
        <p>Click a barline on the canvas, or right-click a measure and choose "Measure properties…".</p>
      </div>
    )
  }

  const templateMatch = NAVIGATION_TEMPLATES.find((t) => t.id === navigationValue)
  const isFreeText = navigationValue !== null && !templateMatch
  const [freeText, setFreeText] = useState(isFreeText ? navigationValue : "")

  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="rounded-md bg-secondary/50 p-3">
        <div className="text-xs text-muted-foreground">Bar number</div>
        <div className="text-sm font-medium">{barNumber}</div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Navigation mark</Label>
        <Select
          value={templateMatch ? templateMatch.id : navigationValue !== null ? "__freeText__" : "__none__"}
          onValueChange={(v) => {
            if (v === "__none__") { onClearNavigation?.(); return }
            if (v === "__freeText__") { onSetNavigation?.(freeText); return }
            onSetNavigation?.(v)
          }}
        >
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">(none)</SelectItem>
            {NAVIGATION_TEMPLATES.map((t) => (
              <SelectItem key={t.id} value={t.renderedText}>{t.label}</SelectItem>
            ))}
            <SelectItem value="__freeText__">Free text…</SelectItem>
          </SelectContent>
        </Select>
        {(isFreeText || navigationValue === null) && (
          <Input
            value={freeText}
            onChange={(e) => {
              setFreeText(e.target.value)
              onSetNavigation?.(e.target.value)
            }}
            placeholder="Custom direction…"
            className="h-8"
          />
        )}
        {navigationValue !== null && (
          <button
            onClick={() => onClearNavigation?.()}
            className="toolbar-btn h-7 text-xs text-destructive"
          >
            Clear
          </button>
        )}
      </div>

      <Separator />

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="measure-line-break" className="text-xs text-muted-foreground">Line break</Label>
          <button
            id="measure-line-break"
            onClick={() => onToggleLineBreak?.()}
            className={cn("toolbar-btn h-6 px-2 text-xs", hasLineBreak && "active")}
          >
            {hasLineBreak ? "On" : "Off"}
          </button>
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="measure-page-break" className="text-xs text-muted-foreground">Page break</Label>
          <button
            id="measure-page-break"
            onClick={() => onTogglePageBreak?.()}
            className={cn("toolbar-btn h-6 px-2 text-xs", hasPageBreak && "active")}
          >
            {hasPageBreak ? "On" : "Off"}
          </button>
        </div>
      </div>

      {measureProperty && (
        <>
          <Separator />
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="measure-repeat-start" className="text-xs text-muted-foreground">Repeat start</Label>
              <button
                id="measure-repeat-start"
                onClick={() => onSetRepeatStart?.(!measureProperty.repeatStart)}
                className={cn("toolbar-btn h-6 px-2 text-xs", measureProperty.repeatStart && "active")}
              >
                {measureProperty.repeatStart ? "On" : "Off"}
              </button>
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="measure-repeat-end" className="text-xs text-muted-foreground">Repeat end</Label>
              <button
                id="measure-repeat-end"
                onClick={() => onSetRepeatEnd?.(!measureProperty.repeatEnd)}
                className={cn("toolbar-btn h-6 px-2 text-xs", measureProperty.repeatEnd && "active")}
              >
                {measureProperty.repeatEnd ? "On" : "Off"}
              </button>
            </div>
            {measureProperty.repeatEnd && (
              <div className="flex items-center justify-between">
                <Label htmlFor="measure-repetition-count" className="text-xs text-muted-foreground">Play count</Label>
                <Input
                  id="measure-repetition-count"
                  type="number"
                  min={1}
                  className="h-7 w-16"
                  value={measureProperty.repetitionCount ?? ""}
                  placeholder="2"
                  onChange={(e) => {
                    const n = e.target.value === "" ? null : Number.parseInt(e.target.value, 10)
                    onSetRepetitionCount?.(n !== null && n > 0 ? n : null)
                  }}
                />
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs text-muted-foreground">Barline{measureProperty.repeatEnd ? " (hidden by repeat)" : ""}</Label>
              <Select
                value={measureProperty.barlineEnd}
                disabled={measureProperty.repeatEnd}
                onValueChange={(v) => onSetBarlineEnd?.(v as BarlineType)}
              >
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(BARLINE_TYPE_LABELS) as BarlineType[]).map((type) => (
                    <SelectItem key={type} value={type}>{BARLINE_TYPE_LABELS[type]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <PickupControl
              idPrefix="measure"
              label="Partial bar"
              beats={measureProperty.partialLength ? lengthToPickupBeats(measureProperty.partialLength, timeSignature) : null}
              timeSignature={timeSignature}
              onChange={(beats) =>
                onSetPartialLength?.(beats === null ? null : pickupBeatsToLength(beats, timeSignature))
              }
            />
          </div>
        </>
      )}
    </div>
  )
}

function VoltaForm({
  volta,
  measureCount,
  barNumberOffset,
  onTextChange,
  onRangeChange,
  onRemove,
}: {
  volta: Volta | null
  measureCount: number
  barNumberOffset: number  // displayBarNumber of bar 0: 0 with a pickup, else 1
  onTextChange?: (text: string) => void
  onRangeChange?: (startIndex: number, endIndex: number) => void
  onRemove?: () => void
}) {
  if (!volta) {
    return (
      <div className="flex flex-col gap-2 p-3 text-xs text-muted-foreground">
        <p>No volta selected.</p>
        <p>Click a volta bracket on the canvas to edit it here.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Text</Label>
        <Input
          value={volta.text}
          onChange={(e) => onTextChange?.(e.target.value)}
          placeholder="1."
          className="h-8"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Range (bar numbers)</Label>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={barNumberOffset}
            max={measureCount - 1 + barNumberOffset}
            className="h-8"
            value={volta.startIndex + barNumberOffset}
            onChange={(e) => {
              const n = Number.parseInt(e.target.value, 10)
              if (Number.isNaN(n)) return
              onRangeChange?.(n - barNumberOffset, volta.endIndex)
            }}
          />
          <span className="text-xs text-muted-foreground">to</span>
          <Input
            type="number"
            min={barNumberOffset}
            max={measureCount - 1 + barNumberOffset}
            className="h-8"
            value={volta.endIndex + barNumberOffset}
            onChange={(e) => {
              const n = Number.parseInt(e.target.value, 10)
              if (Number.isNaN(n)) return
              onRangeChange?.(volta.startIndex, n - barNumberOffset)
            }}
          />
        </div>
      </div>

      <Separator />

      <Button variant="outline" className="text-destructive" onClick={() => onRemove?.()}>
        Remove volta
      </Button>
    </div>
  )
}

const MAX_DIVISI_LINES_SHOWN = 3   // mirrors MAX_DIVISI_LINES in the model

function SplitPitchesBlock({
  properties,
  onVoiceLineSelect,
  onVoiceLineRemove,
}: {
  properties: NoteProperties
  onVoiceLineSelect?: (line: number) => void
  onVoiceLineRemove?: (line: number) => void
}) {
  const lines = properties.linePitches ?? []
  const currentLine = properties.voiceLine ?? 1
  const accidentalMark = (accidental: Accidental | null) =>
    accidental === "sharp" ? "#" : accidental === "flat" ? "b" : accidental === "natural" ? "♮" : ""
  const octaveMark = (octave: number) =>
    octave === 0 ? "" : octave > 0 ? ` ${"·".repeat(octave)}↑` : ` ${"·".repeat(-octave)}↓`
  return (
    <>
      <Separator />
      <div className="flex flex-col gap-1.5" data-testid="split-pitches">
        <Label className="text-xs text-muted-foreground">Split pitches</Label>
        {lines.map((pitch, index) => {
          const line = index + 1
          return (
            <div key={line} className="flex items-center gap-1">
              <button
                onClick={() => onVoiceLineSelect?.(line)}
                aria-current={currentLine === line}
                className={cn("toolbar-btn h-7 flex-1 justify-start px-2 text-xs", currentLine === line && "active")}
              >
                Line {line}: {pitch.degree}{accidentalMark(pitch.accidental)}{octaveMark(pitch.octave)}
              </button>
              {line > 1 && (
                <button
                  onClick={() => onVoiceLineRemove?.(line)}
                  aria-label={`Remove line ${line}`}
                  className="toolbar-btn h-7 w-7 text-xs"
                >
                  ×
                </button>
              )}
            </div>
          )
        })}
        {lines.length < MAX_DIVISI_LINES_SHOWN && (
          <button
            onClick={() => onVoiceLineSelect?.(lines.length + 1)}
            className={cn("toolbar-btn h-7 text-xs", currentLine === lines.length + 1 && "active")}
          >
            + Add line {lines.length + 1} (then type 1–7)
          </button>
        )}
      </div>
    </>
  )
}

function NotePropertiesForm({
  properties,
  onChange,
  onVoiceLineSelect,
  onVoiceLineRemove,
  onRemoveSlur,
}: {
  properties: NoteProperties
  onChange: (property: string, value: unknown) => void
  onVoiceLineSelect?: (line: number) => void
  onVoiceLineRemove?: (line: number) => void
  onRemoveSlur?: () => void
}) {
  const degreeNames = ["", "Do", "Re", "Mi", "Fa", "Sol", "La", "Si"]
  const durationLabels: Record<string, string> = {
    whole: "Whole (1)",
    half: "Half (1/2)",
    quarter: "Quarter (1/4)",
    eighth: "Eighth (1/8)",
    sixteenth: "16th (1/16)",
    thirtysecond: "32nd (1/32)",
  }

  const octaveLabel = properties.octave === 0
    ? "Center"
    : properties.octave > 0
    ? `${properties.octave} oct. up`
    : `${Math.abs(properties.octave)} oct. down`

  return (
    <div className="flex flex-col gap-3 p-3">
      {/* Note Summary */}
      <div className="rounded-md bg-secondary/50 p-3">
        <div className="flex items-center justify-between">
          <span className="font-serif text-3xl">
            {properties.degree || "0"}
            {properties.accidental === "sharp" && <sup className="text-sm">#</sup>}
            {properties.accidental === "flat" && <sup className="text-sm">b</sup>}
            {properties.accidental === "natural" && <sup className="text-sm">♮</sup>}
          </span>
          <div className="text-right">
            <div className="text-sm font-medium">
              {properties.degree ? degreeNames[properties.degree] : "Rest"}
            </div>
            <div className="text-xs text-muted-foreground">
              {durationLabels[properties.duration]}
            </div>
          </div>
        </div>
      </div>

      {/* Duration */}
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Duration</Label>
        <div className="grid grid-cols-6 gap-1">
          {(["whole", "half", "quarter", "eighth", "sixteenth", "thirtysecond"] as Duration[]).map((dur) => (
            <button
              key={dur}
              onClick={() => onChange("duration", dur)}
              className={cn(
                "toolbar-btn h-7 text-xs",
                properties.duration === dur && "active"
              )}
              title={durationLabels[dur]}
            >
              {dur === "whole" && "1"}
              {dur === "half" && "½"}
              {dur === "quarter" && "¼"}
              {dur === "eighth" && "⅛"}
              {dur === "sixteenth" && "¹⁄₁₆"}
              {dur === "thirtysecond" && "¹⁄₃₂"}
            </button>
          ))}
        </div>
      </div>

      {properties.type === "note" && (
        <SplitPitchesBlock
          properties={properties}
          onVoiceLineSelect={onVoiceLineSelect}
          onVoiceLineRemove={onVoiceLineRemove}
        />
      )}

      <Separator />

      {/* Octave */}
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Octave</Label>
        <div className="flex items-center gap-2">
          <button onClick={() => onChange("octave", properties.octave - 1)} className="toolbar-btn h-7 w-7 text-xs">↓</button>
          <span className="flex-1 text-center text-xs">{octaveLabel}</span>
          <button onClick={() => onChange("octave", properties.octave + 1)} className="toolbar-btn h-7 w-7 text-xs">↑</button>
        </div>
      </div>

      <Separator />

      {/* Accidentals */}
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Accidental</Label>
        <div className="flex gap-1">
          {[
            { value: "sharp" as Accidental, label: "#" },
            { value: "flat" as Accidental, label: "b" },
            { value: "natural" as Accidental, label: "♮" },
          ].map(({ value, label }) => (
            <button
              key={value}
              onClick={() => onChange("accidental", properties.accidental === value ? null : value)}
              className={cn("toolbar-btn h-7 flex-1 text-sm", properties.accidental === value && "active")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <Separator />

      {/* Articulations */}
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Articulation</Label>
        <div className="flex gap-1">
          {[
            { value: "accent" as ArticulationMark, label: ">" },
            { value: "staccato" as ArticulationMark, label: "·" },
            { value: "tenuto" as ArticulationMark, label: "–" },
            { value: "fermata" as ArticulationMark, label: <FermataIcon /> },
          ].map(({ value, label }) => (
            <button
              key={value}
              onClick={() => {
                const newArts = properties.articulations.includes(value)
                  ? properties.articulations.filter((a) => a !== value)
                  : [...properties.articulations, value]
                onChange("articulations", newArts)
              }}
              className={cn("toolbar-btn h-7 flex-1", properties.articulations.includes(value) && "active")}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <Separator />

      {/* Tie */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="tied" className="text-xs text-muted-foreground">Tied to next</Label>
          <button
            id="tied"
            onClick={() => onChange("tied", !properties.tied)}
            className={cn("toolbar-btn h-6 px-2 text-xs", properties.tied && "active")}
          >
            {properties.tied ? "On" : "Off"}
          </button>
        </div>
      </div>
    </div>
  )
}
