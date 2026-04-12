"use client"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Slider } from "@/components/ui/slider"
import { ChevronRight, Music2, FileText, Settings2, Type } from "lucide-react"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"

type PanelMode = "score" | "note" | "slur" | "annotation"

interface DisplaySettings {
  lineSpacing: number
  voiceRowHeight: number
  fontSize: number
  zoom: number
  marginLeft: number
  marginRight: number
  marginTop: number
  marginBottom: number
  voiceLabelWidth: number
}

interface ScoreSettings {
  title: string
  subtitle: string
  composer: string
  composerLabel: string
  arranger: string
  lyricist: string
  key: string
  timeSignature: string
  tempoBpm: number
  tempoLabel: string
  measuresPerRow: number
  showBarNumbers: boolean
  footerText: string
  displaySettings: DisplaySettings
}

interface NoteProperties {
  degree: number | null
  duration: string
  dotted: boolean
  octave: number
  accidental: string | null
  articulations: string[]
  tied: boolean
  inSlur: boolean
  textAbove?: string
  dynamic?: string
}

interface PropertiesPanelProps {
  mode: PanelMode
  scoreSettings: ScoreSettings
  noteProperties?: NoteProperties
  onScoreSettingsChange: (settings: Partial<ScoreSettings>) => void
  onDisplaySettingsChange: (settings: Partial<DisplaySettings>) => void
  onNotePropertyChange: (property: string, value: any) => void
  onRemoveSlur?: () => void
  isCollapsed: boolean
  onToggleCollapse: () => void
}

const keys = ["C", "Db", "D", "Eb", "E", "F", "F#", "Gb", "G", "Ab", "A", "Bb", "B"]
const timeSignatures = ["2/4", "3/4", "4/4", "5/4", "6/8", "9/8", "12/8"]
const dynamics = [
  { value: "none", label: "None" },
  { value: "ppp", label: "ppp" },
  { value: "pp", label: "pp" },
  { value: "p", label: "p" },
  { value: "mp", label: "mp" },
  { value: "mf", label: "mf" },
  { value: "f", label: "f" },
  { value: "ff", label: "ff" },
  { value: "fff", label: "fff" },
  { value: "cresc", label: "cresc." },
  { value: "decresc", label: "decresc." },
  { value: "rit", label: "rit." },
  { value: "accel", label: "accel." },
]

export function PropertiesPanel({
  mode,
  scoreSettings,
  noteProperties,
  onScoreSettingsChange,
  onDisplaySettingsChange,
  onNotePropertyChange,
  onRemoveSlur,
  isCollapsed,
  onToggleCollapse,
}: PropertiesPanelProps) {
  if (isCollapsed) {
    return (
      <div className="flex w-10 flex-col items-center border-l border-border bg-sidebar py-3">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onToggleCollapse}
        >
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
          ) : (
            <Type className="h-4 w-4 text-muted-foreground" />
          )}
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {mode === "score" ? "Score Settings" : mode === "note" ? "Note Properties" : mode === "slur" ? "Slur" : "Annotation"}
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6"
          onClick={onToggleCollapse}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {mode === "score" && (
          <ScoreSettingsForm
            settings={scoreSettings}
            onChange={onScoreSettingsChange}
            onDisplayChange={onDisplaySettingsChange}
          />
        )}
        {mode === "note" && noteProperties && (
          <NotePropertiesForm
            properties={noteProperties}
            onChange={onNotePropertyChange}
            onRemoveSlur={onRemoveSlur}
          />
        )}
      </div>
    </div>
  )
}

const defaultDisplaySettings: DisplaySettings = {
  lineSpacing: 8,
  voiceRowHeight: 36,
  fontSize: 18,
  zoom: 1,
  marginLeft: 30,
  marginRight: 30,
  marginTop: 30,
  marginBottom: 30,
  voiceLabelWidth: 32,
}

function ScoreSettingsForm({
  settings,
  onChange,
  onDisplayChange,
}: {
  settings: ScoreSettings
  onChange: (settings: Partial<ScoreSettings>) => void
  onDisplayChange: (settings: Partial<DisplaySettings>) => void
}) {
  const ds = settings.displaySettings || defaultDisplaySettings
  
  return (
    <Accordion type="multiple" defaultValue={["metadata", "musical", "display"]} className="w-full">
      {/* Metadata Section */}
      <AccordionItem value="metadata" className="border-b-0">
        <AccordionTrigger className="px-3 py-2 text-xs hover:no-underline">
          <span className="flex items-center gap-2">
            <FileText className="h-3.5 w-3.5" />
            Metadata
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-3 pb-3">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="title" className="text-xs text-muted-foreground">Title</Label>
              <Input
                id="title"
                value={settings.title}
                onChange={(e) => onChange({ title: e.target.value })}
                placeholder="Untitled Score"
                className="h-8"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="subtitle" className="text-xs text-muted-foreground">Subtitle</Label>
              <Input
                id="subtitle"
                value={settings.subtitle}
                onChange={(e) => onChange({ subtitle: e.target.value })}
                placeholder="(versi 2024)"
                className="h-8"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="lyricist" className="text-xs text-muted-foreground">Lyricist (left)</Label>
              <Input
                id="lyricist"
                value={settings.lyricist}
                onChange={(e) => onChange({ lyricist: e.target.value })}
                placeholder="Words by..."
                className="h-8"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="composerLabel" className="text-xs text-muted-foreground">Composer Label (right)</Label>
              <Input
                id="composerLabel"
                value={settings.composerLabel}
                onChange={(e) => onChange({ composerLabel: e.target.value })}
                placeholder="Composed by NAME or free text"
                className="h-8"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="arranger" className="text-xs text-muted-foreground">Arranger (right, below)</Label>
              <Input
                id="arranger"
                value={settings.arranger}
                onChange={(e) => onChange({ arranger: e.target.value })}
                placeholder="SATB & Piano by..."
                className="h-8"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="footer" className="text-xs text-muted-foreground">Footer Text</Label>
              <Input
                id="footer"
                value={settings.footerText}
                onChange={(e) => onChange({ footerText: e.target.value })}
                placeholder="PS Efrata 1, GKI Kebonjati"
                className="h-8"
              />
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* Musical Properties Section */}
      <AccordionItem value="musical" className="border-b-0">
        <AccordionTrigger className="px-3 py-2 text-xs hover:no-underline">
          <span className="flex items-center gap-2">
            <Music2 className="h-3.5 w-3.5" />
            Musical Properties
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-3 pb-3">
          <div className="flex flex-col gap-3">
            <div className="flex gap-2">
              <div className="flex flex-1 flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Key (Do =)</Label>
                <Select value={settings.key} onValueChange={(v) => onChange({ key: v })}>
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {keys.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-1 flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Time Sig.</Label>
                <Select value={settings.timeSignature} onValueChange={(v) => onChange({ timeSignature: v })}>
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {timeSignatures.map((ts) => <SelectItem key={ts} value={ts}>{ts}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex gap-2">
              <div className="flex flex-1 flex-col gap-1">
                <Label htmlFor="tempo" className="text-xs text-muted-foreground">Tempo (BPM)</Label>
                <Input
                  id="tempo"
                  type="number"
                  value={settings.tempoBpm}
                  onChange={(e) => onChange({ tempoBpm: parseInt(e.target.value) || 120 })}
                  className="h-8"
                  min={20}
                  max={300}
                />
              </div>
              <div className="flex flex-1 flex-col gap-1">
                <Label htmlFor="tempoLabel" className="text-xs text-muted-foreground">Label</Label>
                <Input
                  id="tempoLabel"
                  value={settings.tempoLabel}
                  onChange={(e) => onChange({ tempoLabel: e.target.value })}
                  placeholder="Tenderly"
                  className="h-8"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="measuresPerRow" className="text-xs text-muted-foreground">Measures per row</Label>
              <Input
                id="measuresPerRow"
                type="number"
                value={settings.measuresPerRow}
                onChange={(e) => onChange({ measuresPerRow: parseInt(e.target.value) || 4 })}
                className="h-8"
                min={2}
                max={8}
              />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="barNumbers" className="text-xs text-muted-foreground">Show bar numbers</Label>
              <Switch
                id="barNumbers"
                checked={settings.showBarNumbers}
                onCheckedChange={(c) => onChange({ showBarNumbers: c })}
              />
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>

      {/* Display Settings Section */}
      <AccordionItem value="display" className="border-b-0">
        <AccordionTrigger className="px-3 py-2 text-xs hover:no-underline">
          <span className="flex items-center gap-2">
            <Settings2 className="h-3.5 w-3.5" />
            Display Settings
          </span>
        </AccordionTrigger>
        <AccordionContent className="px-3 pb-3">
          <div className="flex flex-col gap-4">
            {/* Zoom */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Zoom</Label>
                <span className="text-xs text-muted-foreground">{Math.round(ds.zoom * 100)}%</span>
              </div>
              <Slider
                value={[ds.zoom]}
                onValueChange={([v]) => onDisplayChange({ zoom: v })}
                min={0.5}
                max={2}
                step={0.1}
                className="w-full"
              />
            </div>
            
            {/* Font Size */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Font Size</Label>
                <span className="text-xs text-muted-foreground">{ds.fontSize}px</span>
              </div>
              <Slider
                value={[ds.fontSize]}
                onValueChange={([v]) => onDisplayChange({ fontSize: v })}
                min={12}
                max={28}
                step={1}
                className="w-full"
              />
            </div>
            
            {/* Line Spacing */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Line Spacing</Label>
                <span className="text-xs text-muted-foreground">{ds.lineSpacing}px</span>
              </div>
              <Slider
                value={[ds.lineSpacing]}
                onValueChange={([v]) => onDisplayChange({ lineSpacing: v })}
                min={0}
                max={30}
                step={2}
                className="w-full"
              />
            </div>
            
            {/* Voice Row Height */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-muted-foreground">Voice Row Height</Label>
                <span className="text-xs text-muted-foreground">{ds.voiceRowHeight}px</span>
              </div>
              <Slider
                value={[ds.voiceRowHeight]}
                onValueChange={([v]) => onDisplayChange({ voiceRowHeight: v })}
                min={24}
                max={60}
                step={2}
                className="w-full"
              />
            </div>
            
            <Separator />
            
            {/* Margins */}
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Margin L</Label>
                <Input
                  type="number"
                  value={ds.marginLeft}
                  onChange={(e) => onDisplayChange({ marginLeft: parseInt(e.target.value) || 30 })}
                  className="h-7 text-xs"
                  min={10}
                  max={100}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Margin R</Label>
                <Input
                  type="number"
                  value={ds.marginRight}
                  onChange={(e) => onDisplayChange({ marginRight: parseInt(e.target.value) || 30 })}
                  className="h-7 text-xs"
                  min={10}
                  max={100}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Margin T</Label>
                <Input
                  type="number"
                  value={ds.marginTop}
                  onChange={(e) => onDisplayChange({ marginTop: parseInt(e.target.value) || 30 })}
                  className="h-7 text-xs"
                  min={10}
                  max={100}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label className="text-xs text-muted-foreground">Margin B</Label>
                <Input
                  type="number"
                  value={ds.marginBottom}
                  onChange={(e) => onDisplayChange({ marginBottom: parseInt(e.target.value) || 30 })}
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
                value={ds.voiceLabelWidth}
                onChange={(e) => onDisplayChange({ voiceLabelWidth: parseInt(e.target.value) || 32 })}
                className="h-7 text-xs"
                min={20}
                max={60}
              />
            </div>
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}

function NotePropertiesForm({
  properties,
  onChange,
  onRemoveSlur,
}: {
  properties: NoteProperties
  onChange: (property: string, value: any) => void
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
              {durationLabels[properties.duration]}{properties.dotted ? ", dotted" : ""}
            </div>
          </div>
        </div>
      </div>

      {/* Duration */}
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Duration</Label>
        <div className="grid grid-cols-6 gap-1">
          {["whole", "half", "quarter", "eighth", "sixteenth", "thirtysecond"].map((dur) => (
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
        <button
          onClick={() => onChange("dotted", !properties.dotted)}
          className={cn("toolbar-btn h-7 text-xs", properties.dotted && "active")}
        >
          • Dotted
        </button>
      </div>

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
            { value: "sharp", label: "#" },
            { value: "flat", label: "b" },
            { value: "natural", label: "♮" },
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
            { value: "accent", label: ">" },
            { value: "staccato", label: "·" },
            { value: "fermata", label: "𝄐" },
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

      {/* Dynamics */}
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Dynamic</Label>
        <Select value={properties.dynamic || "none"} onValueChange={(v) => onChange("dynamic", v === "none" ? null : v)}>
          <SelectTrigger className="h-8"><SelectValue placeholder="None" /></SelectTrigger>
          <SelectContent>
            {dynamics.map((d) => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Text Above */}
      <div className="flex flex-col gap-1.5">
        <Label className="text-xs text-muted-foreground">Text Above Note</Label>
        <Input
          value={properties.textAbove || ""}
          onChange={(e) => onChange("textAbove", e.target.value)}
          placeholder="e.g., unis., solo"
          className="h-8"
        />
      </div>

      <Separator />

      {/* Tie & Slur */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="tied" className="text-xs text-muted-foreground">Tied to next</Label>
          <Switch id="tied" checked={properties.tied} onCheckedChange={(c) => onChange("tied", c)} />
        </div>
        {properties.inSlur && (
          <div className="flex items-center justify-between rounded-md bg-secondary/50 p-2">
            <span className="text-xs text-muted-foreground">Part of slur</span>
            <Button variant="ghost" size="sm" className="h-6 text-xs text-destructive" onClick={onRemoveSlur}>
              Remove
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
