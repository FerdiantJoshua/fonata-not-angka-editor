// Export a score, import it with the same settings, compare the music.
// Ignored (see "Fonata exports round-trip" in the import spec):
// - ids
// - modulation cues (come back as text)
// - ties between equal pitches (come back as sustain dots)
// - mid-bar breaks (the bar stays whole; only the barline is written, and import skips it)
import { describe, it, expect } from "vitest"
import { readFileSync, readdirSync } from "node:fs"
import { resolve } from "node:path"
import type { Note, Part, Score } from "@/src/model"
import { DEFAULT_DIVISION } from "@/src/model"
import { expectedMeasureLength, noteTicks } from "@/src/model/accessors"
import { DEMO_SCORE } from "@/src/model/demo-score"
import { parseNotangka } from "../../notangka-file"
import { openingKeyName, packMxl, readMusicXmlPrefs, serializeMusicXml } from "../index"
import { unzipSync, strFromU8 } from "fflate"
import { buildScoreFromMusicXml } from "./build"
import { readMusicXml } from "./read"
import { scanMusicXml } from "./scan"

const SAMPLE_DIR = resolve(__dirname, "../../../../sample")

function importWithSettings(xml: string | Uint8Array, score: Score, exportPrefs: Record<string, unknown>): Score {
  const prefs = readMusicXmlPrefs(exportPrefs)
  const visible = score.parts.filter((part) => part.visible)
  const scan = scanMusicXml(readMusicXml(xml))
  const result = buildScoreFromMusicXml(scan, {
    keyName: openingKeyName(score),
    tonicMode: score.tonicMode === "la" ? "la" : "do",
    baseOctave: prefs.baseOctave,
    candidates: scan.candidates.map((candidate, index) => ({
      id: candidate.id, included: true, name: visible[index].name,
      octaveShift: prefs.parts[visible[index].id]?.octaveShift ?? 0,
    })),
  }, score, "round-trip.musicxml")
  return result.score
}

function roundTrip(score: Score, exportPrefs: Record<string, unknown>): Score {
  const prefs = readMusicXmlPrefs(exportPrefs)
  const visible = score.parts.filter((part) => part.visible)
  const xml = serializeMusicXml(score, prefs, { includedPartIds: visible.map((part) => part.id) })
  return importWithSettings(xml, score, exportPrefs)
}

// ── Canonical form ──────────────────────────────────────────────────────────
// Import re-splits notes at beats and turns a tie between equal pitches into sustain dots, so a
// score is compared by what sounds, not by how its runs are cut:
// - a note and its sustain dots = one span with a total length
// - a note tied to an equal pitch continues the span before it
// - adjacent rests = one span
// - a natural sign is no accidental
// A bar whose length differs from its meter (an invalid bar) is skipped: import fills bars to length.
type Token =
  | { kind: "continuation"; ticks: number }
  | { kind: "rest"; ticks: number }
  | { kind: "note"; pitch: string; ticks: number; articulations: string[] }
  | { kind: "tuplet"; pitch: string; duration: string; ratio: string; position: string }

const pitchKey = (note: Note) =>
  JSON.stringify([note.degree, note.octave, note.accidental === "natural" ? null : note.accidental,
    (note.divisi ?? []).map((pitch) => [pitch.degree, pitch.octave, pitch.accidental === "natural" ? null : pitch.accidental])])

function tokensOf(part: Part, previousTail: { note: Note | null }): Token[][] {
  return part.measures.map((measure) => {
    const tokens: Token[] = []
    for (const note of measure.notes) {
      if (note.tuplet) {
        tokens.push({ kind: "tuplet", pitch: note.type === "note" ? pitchKey(note) : note.type, duration: note.duration,
          ratio: `${note.tuplet.ratio.actual}:${note.tuplet.ratio.normal}`, position: note.tuplet.position })
        previousTail.note = null
        continue
      }
      const ticks = noteTicks(note)
      const last = tokens[tokens.length - 1]
      if (note.type === "dot") {
        if (last && "ticks" in last) last.ticks += ticks
        else tokens.push({ kind: "continuation", ticks })
        continue
      }
      if (note.type === "rest") {
        if (last?.kind === "rest") last.ticks += ticks
        else tokens.push({ kind: "rest", ticks })
        previousTail.note = null
        continue
      }
      const continuesTie = previousTail.note?.tied === true && pitchKey(previousTail.note) === pitchKey(note)
      if (continuesTie) {
        if (last && "ticks" in last) last.ticks += ticks
        else tokens.push({ kind: "continuation", ticks })
      } else {
        tokens.push({ kind: "note", pitch: pitchKey(note), ticks, articulations: note.articulations })
      }
      previousTail.note = note
    }
    // A bar that ends on a dot run keeps its tie state: the sounding note is still the last one.
    return tokens
  })
}

function isFullBar(score: Score, part: Part, measureIndex: number): boolean {
  const expected = expectedMeasureLength(score, measureIndex)
  const stored = part.measures[measureIndex].notes.reduce((sum, note) => sum + noteTicks(note), 0)
  return Math.abs(stored - (4 * DEFAULT_DIVISION * expected.numerator) / expected.denominator) < 0.5
}

function differences(original: Score, imported: Score): string[] {
  const problems: string[] = []
  const visible = original.parts.filter((part) => part.visible)
  if (imported.parts.length !== visible.length) return [`part count ${imported.parts.length} vs ${visible.length}`]
  if (imported.measureProperties.length !== original.measureProperties.length) {
    return [`bar count ${imported.measureProperties.length} vs ${original.measureProperties.length}`]
  }
  visible.forEach((part, partIndex) => {
    const expected = tokensOf(part, { note: null })
    const actual = tokensOf(imported.parts[partIndex], { note: null })
    expected.forEach((tokens, measureIndex) => {
      if (!isFullBar(original, part, measureIndex)) return
      if (JSON.stringify(tokens) !== JSON.stringify(actual[measureIndex])) problems.push(`${part.name} bar ${measureIndex + 1}`)
    })
  })
  return problems
}

describe("round trip: export → import", () => {
  it("DEMO_SCORE keeps every part's notes", () => {
    const imported = roundTrip(DEMO_SCORE, {})
    expect(differences(DEMO_SCORE, imported)).toEqual([])
  })

  it("DEMO_SCORE keeps every part's notes through a compressed (.mxl) export", () => {
    const prefs = readMusicXmlPrefs({})
    const xml = serializeMusicXml(DEMO_SCORE, prefs, { includedPartIds: DEMO_SCORE.parts.filter((part) => part.visible).map((part) => part.id) })
    const archive = packMxl(xml)
    expect(strFromU8(unzipSync(archive)["score.musicxml"])).toBe(xml)   // same bytes as the uncompressed export
    const imported = importWithSettings(archive, DEMO_SCORE, {})
    expect(differences(DEMO_SCORE, imported)).toEqual([])
  })

  it("a mid-bar break leaves the bar whole and is not imported back", () => {
    const included = DEMO_SCORE.parts.filter((part) => part.visible)
    const xml = serializeMusicXml(DEMO_SCORE, readMusicXmlPrefs({}), { includedPartIds: included.map((part) => part.id) })
    // Bar 33's double barline, once per part. Bar 36's break has no barline, so it writes nothing.
    expect(DEMO_SCORE.midBarBreaks.map((midBarBreak) => midBarBreak.barline)).toEqual(["double", "none"])
    expect(xml.match(/<barline location="middle">/g)).toHaveLength(included.length)
    const imported = importWithSettings(xml, DEMO_SCORE, {})
    expect(imported.midBarBreaks).toEqual([])
    expect(imported.measureProperties).toHaveLength(DEMO_SCORE.measureProperties.length)
  })

  const samples = readdirSync(SAMPLE_DIR).filter((name) => /\.(fonata|notangka)$/.test(name))
  it.each(samples)("%s", (name) => {
    const parsed = parseNotangka(readFileSync(resolve(SAMPLE_DIR, name), "utf8"))
    if (parsed.kind === "hard-failure") return
    const imported = roundTrip(parsed.score, parsed.exportPrefs)
    expect(differences(parsed.score, imported)).toEqual([])
  })
})
