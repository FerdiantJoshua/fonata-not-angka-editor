// Directions and harmonies → annotations, chords, score tempo.
//
// Anchoring (design decision 8):
// - A per-part mark (dynamic, words, wedge) goes to the candidate matching its <staff> / <voice>,
//   else the first included candidate on that staff. No such candidate → dropped and reported.
// - Its anchor note is the last event starting at or before its time, in that bar. Nothing before
//   it → the bar's first event. A bar with no events → the part's first note of that bar.
// - Tempo, navigation and rehearsal are score-wide (partId null). Only the lead part's are read:
//   other parts usually repeat them, and Fonata keeps one.
import type { Annotation, ChordSymbol, DynamicValue, Note, Part } from "@/src/model"
import { DEFAULT_DIVISION, NAVIGATION_TEMPLATES } from "@/src/model"
import { CHORD_TICKS_PER_QUARTER, makeId } from "@/src/model/accessors"
import type { ReportCollector } from "./report"
import {
  TICK_EPSILON, type DirectionItem, type ImportScan, type ParsedDirection, type ParsedHarmony, type ParsedNote,
  type ScanCandidate,
} from "./types"

export interface DirectionTarget {
  candidate: ScanCandidate
  part: Part
  headBySource: Map<ParsedNote, Note>
}

export interface DirectionResult {
  annotations: Annotation[]
  chords: ChordSymbol[]
  tempo: { bpm: number; label: string | null } | null
}

const FONATA_DYNAMICS = new Set<string>(["pp", "p", "mp", "mf", "f", "ff", "sfz"] satisfies DynamicValue[])
export const REHEARSAL_MAX_LENGTH = 4

// Words ↔ navigation template: lower-cased with every space removed.
const squash = (text: string) => text.toLowerCase().replace(/\s+/g, "")
const NAVIGATION_BY_WORDS = new Map(NAVIGATION_TEMPLATES.map((template) => [squash(template.renderedText), template.renderedText]))

// A <sound> with no words: the closest navigation mark.
function navigationFromSound(sound: ParsedDirection["sound"]): string | null {
  if (sound.tocoda) return "To Coda"
  if (sound.dacapo) return "D.C. al Fine"
  if (sound.dalsegno) return "D.S. al Fine"
  if (sound.fine) return "Fine"
  return null
}

// ── Anchoring ───────────────────────────────────────────────────────────────

function pickTarget(targets: DirectionTarget[], staff: number, voice: number | null): DirectionTarget | null {
  const onStaff = targets.filter((target) => target.candidate.staff === staff)
  return onStaff.find((target) => voice !== null && target.candidate.voice === voice) ?? onStaff[0] ?? null
}

function anchorNote(target: DirectionTarget, measureIndex: number, timeTicks: number): Note | null {
  const events = target.candidate.eventsByMeasure[measureIndex] ?? []
  let chosen: ParsedNote | undefined
  for (const event of events) if (event.startTicks <= timeTicks + TICK_EPSILON) chosen = event
  chosen ??= events[0]
  const head = chosen ? target.headBySource.get(chosen) : undefined
  return head ?? target.part.measures[measureIndex]?.notes[0] ?? null
}

// The last note starting strictly before `timeTicks`, searching back through earlier bars.
function lastNoteBefore(target: DirectionTarget, measureIndex: number, timeTicks: number): Note | null {
  for (let index = measureIndex; index >= 0; index--) {
    const events = target.candidate.eventsByMeasure[index] ?? []
    for (let position = events.length - 1; position >= 0; position--) {
      if (index < measureIndex || events[position].startTicks < timeTicks - TICK_EPSILON) {
        const head = target.headBySource.get(events[position])
        if (head) return head
      }
    }
  }
  return null
}

function measureIndexOfNote(part: Part, noteId: string): number {
  return part.measures.findIndex((measure) => measure.notes.some((note) => note.id === noteId))
}

// ── Chord text ──────────────────────────────────────────────────────────────

// <kind> value → suffix, when the file gives no <kind text>. The reverse of export's table.
const SUFFIX_BY_KIND: Record<string, string> = {
  major: "", minor: "m", dominant: "7", "major-seventh": "maj7", "minor-seventh": "m7",
  "half-diminished": "m7b5", diminished: "dim", "diminished-seventh": "dim7", augmented: "aug",
  "augmented-seventh": "7#5", "suspended-fourth": "sus4", "suspended-second": "sus2",
  "major-sixth": "6", "minor-sixth": "m6", "dominant-ninth": "9", "major-ninth": "maj9", "minor-ninth": "m9",
  power: "5", other: "",
}

function noteName(step: string, alter: number): string {
  return step + (alter > 0 ? "#".repeat(alter) : alter < 0 ? "b".repeat(-alter) : "")
}

export function chordTextOf(harmony: ParsedHarmony): string | null {
  if (harmony.kindValue === "none") {
    const text = (harmony.kindText ?? "").trim()
    return text === "" ? "N.C." : text
  }
  if (!harmony.rootStep) return null
  const suffix = harmony.kindText ?? SUFFIX_BY_KIND[harmony.kindValue] ?? ""
  const bass = harmony.bassStep ? `/${noteName(harmony.bassStep, harmony.bassAlter)}` : ""
  return `${noteName(harmony.rootStep, harmony.rootAlter)}${suffix}${bass}`
}

// ── Entry point ─────────────────────────────────────────────────────────────

interface OpenWedge {
  target: DirectionTarget
  startNote: Note
  value: "cresc" | "dim"
}

export function convertDirections(
  scan: ImportScan,
  targets: DirectionTarget[],
  measureCount: number,
  report: ReportCollector,
): DirectionResult {
  const annotations: Annotation[] = []
  const chords: ChordSymbol[] = []
  let tempo: DirectionResult["tempo"] = null
  if (targets.length === 0) return { annotations, chords, tempo }

  const leadPartIndex = targets[0].candidate.partIndex
  const leadTarget = targets[0]
  const rehearsalBars = new Set<number>()

  const add = (annotation: Omit<Annotation, "id" | "italic"> & { italic?: boolean }) => {
    annotations.push({ id: makeId(), italic: false, ...annotation })
  }

  scan.parts.forEach((part, partIndex) => {
    const isLead = partIndex === leadPartIndex
    const partTargets = targets.filter((target) => target.candidate.partIndex === partIndex)
    const openWedges = new Map<number, OpenWedge>()

    for (const measure of part.measures) {
      if (measure.index >= measureCount) break
      for (const direction of measure.directions) {
        const staff = direction.staff ?? 1
        const target = pickTarget(partTargets, staff, direction.voice)

        // Tempo and its label.
        const metronome = direction.items.find((item): item is Extract<DirectionItem, { type: "metronome" }> => item.type === "metronome")
        const bpm = metronome?.bpm ?? direction.sound.tempo ?? null
        const words = direction.items.filter((item): item is Extract<DirectionItem, { type: "words" }> => item.type === "words")
        let tempoLabelUsed = false
        if (isLead && bpm !== null) {
          const anchor = anchorNote(leadTarget, measure.index, direction.timeTicks)
          if (tempo === null) {
            tempo = { bpm, label: words.length > 0 ? words.map((item) => item.text).join(" ") : null }
            tempoLabelUsed = true
          } else if (anchor) {
            add({
              partId: null, measureIndex: measureIndexOfNote(leadTarget.part, anchor.id), noteId: anchor.id,
              endNoteId: null, type: "tempoChange", value: String(bpm),
            })
          }
        }

        let navigationFound = false
        for (const item of direction.items) {
          switch (item.type) {
            case "dynamics": {
              if (!target) { report.add("directionExcluded", measure.index); break }
              const anchor = anchorNote(target, measure.index, direction.timeTicks)
              if (!anchor) break
              const isKnown = FONATA_DYNAMICS.has(item.value)
              if (!isKnown) report.add("dynamicAsText", measure.index)
              add({
                partId: target.part.id, measureIndex: measureIndexOfNote(target.part, anchor.id), noteId: anchor.id,
                endNoteId: null, type: isKnown ? "dynamic" : "text", value: item.value,
                italic: !isKnown, bold: isKnown ? undefined : true,
              })
              break
            }
            case "words": {
              const navigation = NAVIGATION_BY_WORDS.get(squash(item.text))
              if (navigation) {
                navigationFound = true
                if (isLead) add({ partId: null, measureIndex: measure.index, noteId: null, endNoteId: null, type: "navigation", value: navigation })
                break
              }
              if (tempoLabelUsed && bpm !== null) break     // became the score tempo's label
              if (bpm !== null && isLead) {
                // A later tempo's words are text above all parts, so they are not lost.
                const anchor = anchorNote(leadTarget, measure.index, direction.timeTicks)
                if (anchor) {
                  add({
                    partId: null, measureIndex: measureIndexOfNote(leadTarget.part, anchor.id), noteId: anchor.id, endNoteId: null,
                    type: "text", value: item.text, italic: item.italic, bold: item.bold || undefined,
                  })
                }
                break
              }
              if (!target) { report.add("directionExcluded", measure.index); break }
              const anchor = anchorNote(target, measure.index, direction.timeTicks)
              if (!anchor) break
              add({
                partId: target.part.id, measureIndex: measureIndexOfNote(target.part, anchor.id), noteId: anchor.id,
                endNoteId: null, type: "text", value: item.text, italic: item.italic, bold: item.bold || undefined,
              })
              break
            }
            case "wedge": {
              if (item.kind === "stop") {
                const open = openWedges.get(item.number)
                if (!open) break
                openWedges.delete(item.number)
                const end = lastNoteBefore(open.target, measure.index, direction.timeTicks) ?? open.startNote
                const startMeasure = measureIndexOfNote(open.target.part, open.startNote.id)
                const endMeasure = measureIndexOfNote(open.target.part, end.id)
                const endsBeforeStart = endMeasure < startMeasure
                add({
                  partId: open.target.part.id, measureIndex: startMeasure, noteId: open.startNote.id,
                  endNoteId: endsBeforeStart ? open.startNote.id : end.id, type: "hairpin", value: open.value,
                })
                break
              }
              if (!target) { report.add("directionExcluded", measure.index); break }
              const anchor = anchorNote(target, measure.index, direction.timeTicks)
              if (anchor) {
                openWedges.set(item.number, {
                  target, startNote: anchor, value: item.kind === "crescendo" ? "cresc" : "dim",
                })
              }
              break
            }
            case "segno":
            case "coda":
              navigationFound = true
              if (isLead) add({ partId: null, measureIndex: measure.index, noteId: null, endNoteId: null, type: "navigation", value: item.type })
              break
            case "rehearsal": {
              if (!isLead) break
              if (rehearsalBars.has(measure.index)) { report.add("rehearsalExtra", measure.index); break }
              rehearsalBars.add(measure.index)
              const value = item.text.slice(0, REHEARSAL_MAX_LENGTH)
              if (value.length < item.text.length) report.add("rehearsalTrimmed", measure.index)
              add({ partId: null, measureIndex: measure.index, noteId: null, endNoteId: null, type: "rehearsal", value })
              break
            }
          }
        }

        // <sound dacapo/fine/…> with nothing else to say it.
        if (isLead && !navigationFound && direction.items.length === 0) {
          const navigation = navigationFromSound(direction.sound)
          if (navigation) add({ partId: null, measureIndex: measure.index, noteId: null, endNoteId: null, type: "navigation", value: navigation })
        }
      }
    }
  })

  // Chords: every part, first per (bar, beat) wins.
  const taken = new Set<string>()
  for (const part of scan.parts) {
    for (const measure of part.measures) {
      if (measure.index >= measureCount) break
      for (const harmony of measure.harmonies) {
        const text = chordTextOf(harmony)
        if (text === null) continue
        const tickOffset = Math.round((harmony.timeTicks / DEFAULT_DIVISION) * CHORD_TICKS_PER_QUARTER)
        const slot = `${measure.index}:${tickOffset}`
        if (taken.has(slot)) { report.add("harmonyDuplicate", measure.index); continue }
        taken.add(slot)
        chords.push({ id: makeId(), measureIndex: measure.index, tickOffset, text })
      }
    }
  }
  return { annotations, chords, tempo }
}
