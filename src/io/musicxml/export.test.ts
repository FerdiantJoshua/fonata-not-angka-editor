import { describe, it, expect } from "vitest"
import { readFileSync, readdirSync } from "node:fs"
import { resolve } from "node:path"
import { XMLParser } from "fast-xml-parser"
import { DEMO_SCORE, type Annotation, type Duration, type Note, type Score } from "@/src/model"
import { expectedMeasureLength, noteTicks } from "@/src/model/accessors"
import { parseNotangka } from "@/src/io/notangka-file"
import { serializeMusicXml } from "./export"
import type { MusicXmlPrefs } from "./prefs"
import { makeScore, note, rest, sustain, tupletNotes } from "./test-helpers"

const DEFAULT_PREFS: MusicXmlPrefs = { baseOctave: 4, format: "mxl", parts: {} }

const REPEATING = new Set([
  "part", "measure", "note", "direction", "direction-type", "barline", "credit", "credit-words", "creator",
  "lyric", "beam", "tie", "tied", "slur", "tuplet", "harmony", "articulations", "dot", "score-part", "ending",
])
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  isArray: (name) => REPEATING.has(name),
  parseTagValue: false,
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any

function parse(xml: string): Node {
  return parser.parse(xml)["score-partwise"]
}

function exportScore(score: Score, prefs: MusicXmlPrefs = DEFAULT_PREFS, includedPartIds?: string[]) {
  const xml = serializeMusicXml(score, prefs, { includedPartIds })
  return { xml, doc: parse(xml) }
}

const measureOf = (doc: Node, partIndex: number, measureIndex: number): Node => doc.part[partIndex].measure[measureIndex]
const notesOf = (doc: Node, partIndex = 0, measureIndex = 0): Node[] => measureOf(doc, partIndex, measureIndex).note ?? []

function annotation(extra: Partial<Annotation>): Annotation {
  return {
    id: `a-${Math.random().toString(36).slice(2)}`, partId: null, measureIndex: 0, noteId: null, endNoteId: null,
    type: "text", value: "", italic: false, ...extra,
  }
}

describe("file shape and measure attributes", () => {
  it("writes a 4.0 score-partwise with the declaration and DOCTYPE", () => {
    const score = makeScore({ parts: [[[note(1), note(2), note(3), note(4)]]] })
    const { xml, doc } = exportScore(score)
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise')).toBe(true)
    expect(doc["@_version"]).toBe("4.0")
    expect(doc.part).toHaveLength(1)
  })

  it("is byte-identical for the same input", () => {
    const score = makeScore({ parts: [[[note(1), note(2), note(3), note(4)]]] })
    expect(serializeMusicXml(score, DEFAULT_PREFS)).toBe(serializeMusicXml(score, DEFAULT_PREFS))
  })

  it("excluded parts are not written; order follows the score", () => {
    const score = makeScore({ parts: [[[note(1)]], [[note(2)]], [[note(3)]], [[note(4)]]] })
    const { doc } = exportScore(score, DEFAULT_PREFS, ["p1", "p3", "p4"])
    expect(doc.part).toHaveLength(3)
    expect(doc["part-list"]["score-part"].map((entry: Node) => entry["part-name"])).toEqual(["p1", "p3", "p4"])
  })

  it("throws when no part is included", () => {
    const score = makeScore({ parts: [[[note(1)]]] })
    expect(() => serializeMusicXml(score, DEFAULT_PREFS, { includedPartIds: [] })).toThrow()
  })

  it("first measure carries divisions, key, time and clef; la mode writes minor", () => {
    const score = makeScore({
      parts: [[[note(1)]]],
      overrides: { tonicMode: "la", keySignature: { type: "fourths", value: 3 }, timeSignature: { numerator: 3, denominator: 4 } },
    })
    const first = measureOf(exportScore(score).doc, 0, 0)
    expect(first.attributes.divisions).toBe("120")
    expect(first.attributes.key).toEqual({ fifths: "-3", mode: "minor" })
    expect(first.attributes.time).toEqual({ beats: "3", "beat-type": "4" })
    expect(first.attributes.clef).toEqual({ sign: "G", line: "2" })
  })

  it("Treble 8vb and Bass clefs", () => {
    const score = makeScore({ parts: [[[note(1)]], [[note(1)]]] })
    const prefs: MusicXmlPrefs = {
      baseOctave: 4,
      format: "mxl",
      parts: { p1: { octaveShift: -1, clef: "treble-8vb" }, p2: { octaveShift: -1, clef: "bass" } },
    }
    const { doc } = exportScore(score, prefs)
    expect(measureOf(doc, 0, 0).attributes.clef).toEqual({ sign: "G", line: "2", "clef-octave-change": "-1" })
    expect(measureOf(doc, 1, 0).attributes.clef).toEqual({ sign: "F", line: "4" })
  })

  it("key and time changes write new attributes", () => {
    const score = makeScore({
      parts: [[[note(1)], [note(1)], [note(1)]]],
      measureProperties: [{}, { keyChange: { key: "E", tonicMode: "do" } }, { timeSignatureChange: { numerator: 6, denominator: 8 } }],
    })
    const { doc } = exportScore(score)
    expect(measureOf(doc, 0, 1).attributes.key.fifths).toBe("4")
    expect(measureOf(doc, 0, 2).attributes.time).toEqual({ beats: "6", "beat-type": "8" })
    expect(measureOf(doc, 0, 1).attributes.divisions).toBeUndefined()
  })

  it("a pickup bar is number 0, implicit; the next is 1", () => {
    const score = makeScore({
      parts: [[[note(1)], [note(1), note(2), note(3)]]],
      measureProperties: [{ partialLength: { numerator: 1, denominator: 4 } }],
      overrides: { timeSignature: { numerator: 3, denominator: 4 } },
    })
    const { doc } = exportScore(score)
    expect(measureOf(doc, 0, 0)["@_number"]).toBe("0")
    expect(measureOf(doc, 0, 0)["@_implicit"]).toBe("yes")
    expect(measureOf(doc, 0, 1)["@_number"]).toBe("1")
  })

  it("collapsed multi-rest bars are written as separate measures", () => {
    const bar = () => [rest(), rest(), rest(), rest()]
    const score = makeScore({
      parts: [[bar(), bar(), bar(), bar()]],
      measureProperties: [{ collapsed: true, collapseGroupSize: 4 }, {}, {}, {}],
    })
    const { doc } = exportScore(score)
    expect(doc.part[0].measure).toHaveLength(4)
    expect(notesOf(doc, 0, 2)[0].rest["@_measure"]).toBe("yes")
  })
})

describe("pitch, accidentals and notes", () => {
  it("writes pitch with base octave and part shift", () => {
    const score = makeScore({ parts: [[[note(1), note(5), note(1, "quarter", { octave: 1 }), note(2)]]] })
    const prefs: MusicXmlPrefs = { baseOctave: 4, format: "mxl", parts: { p1: { octaveShift: -1, clef: "bass" } } }
    const pitches = notesOf(exportScore(score, prefs).doc).map((entry) => `${entry.pitch.step}${entry.pitch.octave}`)
    expect(pitches).toEqual(["C3", "G3", "C4", "D3"])
  })

  it("sharp then plain prints sharp then natural; alter stays per note", () => {
    const score = makeScore({ parts: [[[note(4, "quarter", { accidental: "sharp" }), note(4), note(1), note(2)]]] })
    const notes = notesOf(exportScore(score).doc)
    expect(notes[0].accidental).toBe("sharp")
    expect(notes[0].pitch.alter).toBe("1")
    expect(notes[1].accidental).toBe("natural")
    expect(notes[1].pitch.alter).toBeUndefined()
  })

  it("marks reset at the barline", () => {
    const score = makeScore({ parts: [[[note(4, "quarter", { accidental: "sharp" })], [note(4)]]] })
    expect(notesOf(exportScore(score).doc, 0, 1)[0].accidental).toBeUndefined()
  })

  it("a tie across the barline prints no mark on the tie-stop note", () => {
    const score = makeScore({
      parts: [[[note(4, "quarter", { accidental: "sharp", tied: true })], [note(4, "quarter", { accidental: "sharp" })]]],
    })
    expect(notesOf(exportScore(score).doc, 0, 1)[0].accidental).toBeUndefined()
  })

  it("tuplet members keep their type and carry time-modification and start/stop", () => {
    const score = makeScore({ parts: [[tupletNotes(3, 2, "half")]] })
    const notes = notesOf(exportScore(score).doc)
    expect(notes.map((entry) => entry.type)).toEqual(["half", "half", "half"])
    expect(notes[0]["time-modification"]).toEqual({ "actual-notes": "3", "normal-notes": "2" })
    expect(notes[0].notations.tuplet[0]["@_type"]).toBe("start")
    expect(notes[2].notations.tuplet[0]["@_type"]).toBe("stop")
  })

  it("a septuplet part writes divisions 840 and duration 120 per note", () => {
    const score = makeScore({ parts: [[tupletNotes(7, 4, "sixteenth")]] })
    const { doc } = exportScore(score)
    expect(measureOf(doc, 0, 0).attributes.divisions).toBe("840")
    expect(notesOf(doc)[0].duration).toBe("120")
  })

  it("accent + staccato + fermata land in notations", () => {
    const score = makeScore({ parts: [[[note(1, "quarter", { articulations: ["accent", "staccato", "fermata"] })]]] })
    const notations = notesOf(exportScore(score).doc)[0].notations
    expect(Object.keys(notations.articulations[0])).toEqual(["accent", "staccato"])
    expect(notations).toHaveProperty("fermata")
  })

  it("divisi writes chord notes that copy type and duration, with no tie or lyric", () => {
    const host = note(5, "quarter", { tied: true, divisi: [{ degree: 3, octave: 0, accidental: null }] })
    const score = makeScore({ parts: [[[host, note(5)]]] })
    score.parts[0].lyricLines = [{ verseNumber: 1, syllables: { [host.id]: { text: "la", connector: "none" } } }]
    const notes = notesOf(exportScore(score).doc)
    expect(notes[0].pitch.step).toBe("G")
    expect(notes[1]).toHaveProperty("chord")
    expect(notes[1].pitch.step).toBe("E")
    expect(notes[1].type).toBe("quarter")
    expect(notes[1].duration).toBe(notes[0].duration)
    expect(notes[1].tie).toBeUndefined()
    expect(notes[1].lyric).toBeUndefined()
    expect(notes[0].lyric).toBeDefined()
  })

  it("dot runs: tie across the barline writes start and stop on both notes", () => {
    const score = makeScore({ parts: [[[note(1), note(2), note(3), note(5)], [sustain(), note(1), note(2), note(3)]]] })
    const { doc } = exportScore(score)
    expect(notesOf(doc, 0, 0)[3].tie[0]["@_type"]).toBe("start")
    expect(notesOf(doc, 0, 1)[0].tie[0]["@_type"]).toBe("stop")
    expect(notesOf(doc, 0, 1)[0].pitch.step).toBe("G")
  })
})

describe("slurs", () => {
  it("overlapping slurs get different numbers; below placement is written", () => {
    const notes = [note(1), note(2), note(3), note(4)]
    const score = makeScore({ parts: [[notes]] })
    score.slurs = [
      { id: "s1", partId: "p1", startNoteId: notes[0].id, endNoteId: notes[2].id, direction: "above" },
      { id: "s2", partId: "p1", startNoteId: notes[1].id, endNoteId: notes[3].id, direction: "below" },
    ]
    const written = notesOf(exportScore(score).doc)
    expect(written[0].notations.slur[0]).toMatchObject({ "@_type": "start", "@_number": "1", "@_placement": "above" })
    expect(written[1].notations.slur[0]).toMatchObject({ "@_type": "start", "@_number": "2", "@_placement": "below" })
    expect(written[2].notations.slur[0]).toMatchObject({ "@_type": "stop", "@_number": "1" })
    expect(written[3].notations.slur[0]).toMatchObject({ "@_type": "stop", "@_number": "2" })
  })
})

describe("barlines, repeats, voltas, breaks", () => {
  const bars = (count: number) => Array.from({ length: count }, () => [note(1), note(2), note(3), note(4)])

  it("final barline", () => {
    const score = makeScore({ parts: [bars(2)], measureProperties: [{}, { barlineEnd: "final" }] })
    const barline = measureOf(exportScore(score).doc, 0, 1).barline[0]
    expect(barline["bar-style"]).toBe("light-heavy")
  })

  it("maps double / heavy / double-heavy", () => {
    const score = makeScore({
      parts: [bars(3)],
      measureProperties: [{ barlineEnd: "double" }, { barlineEnd: "heavy" }, { barlineEnd: "double-heavy" }],
    })
    const { doc } = exportScore(score)
    expect([0, 1, 2].map((index) => measureOf(doc, 0, index).barline[0]["bar-style"])).toEqual(["light-light", "heavy", "heavy-heavy"])
  })

  it("repeat played three times", () => {
    const score = makeScore({ parts: [bars(2)], measureProperties: [{}, { repeatEnd: true, repetitionCount: 3, barlineEnd: "final" }] })
    const barline = measureOf(exportScore(score).doc, 0, 1).barline[0]
    expect(barline.repeat).toMatchObject({ "@_direction": "backward", "@_times": "3" })
    expect(barline["bar-style"]).toBe("light-heavy")
  })

  it("repeat start is a forward repeat; a plain first bar has no left barline", () => {
    const score = makeScore({ parts: [bars(2)], measureProperties: [{}, { repeatStart: true }] })
    const { doc } = exportScore(score)
    expect(measureOf(doc, 0, 0).barline).toBeUndefined()
    expect(measureOf(doc, 0, 1).barline[0]).toMatchObject({ "@_location": "left", repeat: { "@_direction": "forward" } })
  })

  it("first and second endings, both closed with stop", () => {
    const score = makeScore({
      parts: [bars(3)],
      measureProperties: [{}, { repeatEnd: true }, {}],
      overrides: {
        voltas: [
          { id: "v1", startIndex: 1, endIndex: 1, text: "1." },
          { id: "v2", startIndex: 2, endIndex: 2, text: "2." },
        ],
      },
    })
    const { doc } = exportScore(score)
    const first = measureOf(doc, 0, 1).barline
    expect(first[0].ending).toMatchObject([{ "@_number": "1", "@_type": "start", "#text": "1." }])
    expect(first[1].ending[0]).toMatchObject({ "@_number": "1", "@_type": "stop" })
    const second = measureOf(doc, 0, 2).barline
    expect(second[0].ending[0]).toMatchObject({ "@_number": "2", "@_type": "start" })
    expect(second[1].ending[0]["@_type"]).toBe("stop")
  })

  it("a volta without digits is numbered by its place in the run", () => {
    const score = makeScore({
      parts: [bars(2)],
      overrides: { voltas: [{ id: "a", startIndex: 0, endIndex: 0, text: "first" }, { id: "b", startIndex: 1, endIndex: 1, text: "second" }] },
    })
    const { doc } = exportScore(score)
    expect(measureOf(doc, 0, 0).barline[0].ending[0]["@_number"]).toBe("1")
    expect(measureOf(doc, 0, 1).barline[0].ending[0]["@_number"]).toBe("2")
  })

  it("forced line and page breaks are in every included part", () => {
    const score = makeScore({ parts: [bars(3), bars(3)], overrides: { lineBreaks: [1], pageBreaks: [2] } })
    const { doc } = exportScore(score)
    for (const partIndex of [0, 1]) {
      expect(measureOf(doc, partIndex, 1).print["@_new-system"]).toBe("yes")
      expect(measureOf(doc, partIndex, 2).print["@_new-page"]).toBe("yes")
    }
  })
})

describe("mid-bar breaks", () => {
  const bar = () => [note(5), note(5), note(3), note(1)]
  const exportBroken = (barline: "none" | "normal" | "double", parts: Note[][][] = [[bar()]], eighthOffset = 6) =>
    serializeMusicXml(makeScore({
      parts, overrides: { midBarBreaks: [{ measureIndex: 0, eighthOffset, kind: "page", barline }] },
    }), DEFAULT_PREFS)
  const middles = (xml: string) => xml.match(/<barline location="middle">\s*<bar-style>[a-z-]+<\/bar-style>/g) ?? []

  it("writes the barline at the break in every part, and no print mark", () => {
    const xml = exportBroken("double", [[bar()], [bar()]])
    expect(middles(xml)).toHaveLength(2)
    expect(xml).toContain("light-light")
    expect(xml).not.toContain("<print")
    const beforeBarline = xml.slice(0, xml.indexOf('location="middle"'))
    expect(beforeBarline.match(/<note>/g)).toHaveLength(3)
  })
  it("writes Normal as regular and writes nothing for None", () => {
    expect(middles(exportBroken("normal"))[0]).toContain("regular")
    expect(middles(exportBroken("none"))).toEqual([])
  })
  it("writes a sustain that crosses the barline as two tied notes", () => {
    const xml = exportBroken("double", [[[note(5), sustain(), sustain(), sustain()]]])
    expect(xml.match(/<note>/g)).toHaveLength(2)
    expect(xml).toContain('<tie type="start"')
    expect(xml).toContain('<tie type="stop"')
  })
  it("keeps a bar of rests as single rests around the barline", () => {
    const xml = exportBroken("double", [[[rest(), rest(), rest(), rest()]]])
    expect(middles(xml)).toHaveLength(1)
    expect(xml.match(/<rest/g)).toHaveLength(4)
  })
  it("writes nothing for a break that is no longer allowed", () => {
    expect(middles(exportBroken("double", [[[note(5, "half" as Duration), note(5, "half" as Duration)]]]))).toEqual([])
  })
})

describe("directions", () => {
  const oneBar = () => [note(1), note(2), note(3), note(4)]

  it("dynamic on a part goes below; score-wide goes above in the first part", () => {
    const bar = oneBar()
    const score = makeScore({ parts: [[bar]] })
    score.annotations = [
      annotation({ partId: "p1", noteId: bar[0].id, type: "dynamic", value: "mf" }),
      annotation({ partId: null, noteId: bar[0].id, type: "dynamic", value: "ff" }),
    ]
    const directions = measureOf(exportScore(score).doc, 0, 0).direction as Node[]
    const mf = directions.find((direction) => direction["direction-type"][0].dynamics?.mf !== undefined)
    const ff = directions.find((direction) => direction["direction-type"][0].dynamics?.ff !== undefined)
    expect(mf["@_placement"]).toBe("below")
    expect(ff["@_placement"]).toBe("above")
  })

  it("crescendo wedge starts at note 2 and stops after note 3 (note 4's start)", () => {
    const bar = oneBar()
    const score = makeScore({ parts: [[bar]] })
    score.annotations = [annotation({ partId: "p1", noteId: bar[1].id, endNoteId: bar[2].id, type: "hairpin", value: "cresc" })]
    const xml = exportScore(score).xml
    const startAt = xml.indexOf('<wedge type="crescendo"')
    const stopAt = xml.indexOf('<wedge type="stop"')
    const noteTwo = xml.indexOf("<step>D</step>")
    const noteFour = xml.indexOf("<step>F</step>")
    expect(startAt).toBeGreaterThan(-1)
    expect(startAt).toBeLessThan(noteTwo)
    expect(stopAt).toBeGreaterThan(noteTwo)
    expect(stopAt).toBeLessThan(noteFour)
  })

  it("score tempo: metronome, sound and words in the first measure", () => {
    const score = makeScore({ parts: [[oneBar()]], overrides: { tempo: { bpm: 90, label: "Andante" } } })
    const direction = measureOf(exportScore(score).doc, 0, 0).direction[0]
    expect(direction["direction-type"].map((entry: Node) => entry.words ?? entry.metronome)).toEqual([
      "Andante", { "beat-unit": "quarter", "per-minute": "90" },
    ])
    expect(direction.sound["@_tempo"]).toBe("90")
  })

  it("tempo change annotation", () => {
    const bar = oneBar()
    const score = makeScore({ parts: [[bar]] })
    score.annotations = [annotation({ partId: null, noteId: bar[2].id, type: "tempoChange", value: "120" })]
    const directions = measureOf(exportScore(score).doc, 0, 0).direction as Node[]
    expect(directions.some((direction) => direction.sound?.["@_tempo"] === "120")).toBe(true)
  })

  it("D.S. al Coda is words at the end of the measure with dalsegno; segno goes at the start", () => {
    const bar = oneBar()
    const score = makeScore({ parts: [[bar]] })
    score.annotations = [
      annotation({ measureIndex: 0, type: "navigation", value: "D.S. al Coda" }),
      annotation({ measureIndex: 0, type: "navigation", value: "segno" }),
    ]
    const xml = exportScore(score).xml
    expect(xml).toContain('<sound dalsegno="segno"/>')
    expect(xml).toContain('<sound segno="segno"/>')
    expect(xml.indexOf("<segno/>")).toBeLessThan(xml.indexOf("<step>C</step>"))
    expect(xml.indexOf("D.S. al Coda")).toBeGreaterThan(xml.lastIndexOf("<step>F</step>"))
  })

  it("text keeps italic and bold; a modulation cue is raw words; rehearsal is at the start", () => {
    const bar = oneBar()
    const score = makeScore({ parts: [[bar]] })
    score.annotations = [
      annotation({ partId: "p1", noteId: bar[0].id, type: "text", value: "dolce", italic: true, bold: true }),
      annotation({ partId: "p1", noteId: bar[1].id, type: "modulationCue", value: "5/" }),
      annotation({ type: "rehearsal", value: "B" }),
    ]
    const { xml } = exportScore(score)
    expect(xml).toContain('<words font-style="italic" font-weight="bold">dolce</words>')
    expect(xml).toContain("<words>5/</words>")
    expect(xml).toContain("<rehearsal>B</rehearsal>")
    expect(xml.indexOf("<rehearsal>")).toBeLessThan(xml.indexOf("<step>C</step>"))
  })

  it("score-wide text goes only to the first included part, above", () => {
    const first = oneBar()
    const score = makeScore({ parts: [[first], [oneBar()]] })
    score.annotations = [annotation({ partId: null, noteId: first[0].id, type: "text", value: "Slowly" })]
    const { doc } = exportScore(score, DEFAULT_PREFS, ["p1", "p2"])
    const textDirection = (measureOf(doc, 0, 0).direction as Node[]).find((direction) => direction["direction-type"][0].words === "Slowly")
    expect(textDirection["@_placement"]).toBe("above")
    expect(JSON.stringify(measureOf(doc, 1, 0))).not.toContain("Slowly")
  })
})

describe("chord symbols", () => {
  const bar = () => [note(1), note(2), note(3), note(4)]
  const QUARTER = 27720

  it("F#m7b5/A: root, bass and kind text", () => {
    const score = makeScore({ parts: [[bar()]] })
    score.chords = [{ id: "c1", measureIndex: 0, tickOffset: 0, text: "F#m7b5/A" }]
    const harmony = measureOf(exportScore(score).doc, 0, 0).harmony[0]
    expect(harmony.root).toEqual({ "root-step": "F", "root-alter": "1" })
    expect(harmony.bass).toEqual({ "bass-step": "A" })
    expect(harmony.kind).toEqual({ "#text": "half-diminished", "@_text": "m7b5" })
  })

  it("N.C. is kind none with the text kept", () => {
    const score = makeScore({ parts: [[bar()]] })
    score.chords = [{ id: "c1", measureIndex: 0, tickOffset: 0, text: "N.C." }]
    const harmony = measureOf(exportScore(score).doc, 0, 0).harmony[0]
    expect(harmony.kind).toEqual({ "#text": "none", "@_text": "N.C." })
  })

  it("a chord on beat 3 is written before the third note, after two quarters", () => {
    const score = makeScore({ parts: [[bar()]] })
    score.chords = [{ id: "c1", measureIndex: 0, tickOffset: 2 * QUARTER, text: "G" }]
    const xml = exportScore(score).xml
    expect(xml.indexOf("<harmony>")).toBeGreaterThan(xml.indexOf("<step>D</step>"))
    expect(xml.indexOf("<harmony>")).toBeLessThan(xml.indexOf("<step>E</step>"))
    expect(xml).not.toContain("<offset>")
  })

  it("a chord inside a note gets an offset, written even when chords are hidden", () => {
    const score = makeScore({ parts: [[bar()]] })
    score.displaySettings.showChords = false
    score.chords = [{ id: "c1", measureIndex: 0, tickOffset: QUARTER / 2, text: "C" }]
    const harmony = measureOf(exportScore(score).doc, 0, 0).harmony[0]
    expect(harmony.offset).toBe("60")
  })

  it("a chord over another part's triplet widens the carrier's divisions", () => {
    const score = makeScore({ parts: [[bar()], [bar()]] })
    score.chords = [{ id: "c1", measureIndex: 0, tickOffset: QUARTER / 7, text: "C" }]
    const { doc } = exportScore(score)
    expect(measureOf(doc, 0, 0).attributes.divisions).toBe("840")
    expect(measureOf(doc, 1, 0).attributes.divisions).toBe("120")
  })
})

describe("lyrics", () => {
  it("hyphen connectors give begin / end; a second verse is numbered 2; extend is written", () => {
    const notes = [note(1), note(2), note(3), note(4)]
    const score = makeScore({ parts: [[notes]] })
    score.parts[0].lyricLines = [
      {
        verseNumber: 1,
        syllables: {
          [notes[0].id]: { text: "Faith", connector: "hyphen" },
          [notes[1].id]: { text: "ful", connector: "none" },
          [notes[2].id]: { text: "oh", connector: "extend" },
        },
      },
      { verseNumber: 2, syllables: { [notes[0].id]: { text: "Hold", connector: "none" } } },
    ]
    const written = notesOf(exportScore(score).doc)
    expect(written[0].lyric.map((lyric: Node) => [lyric["@_number"], lyric.syllabic, lyric.text])).toEqual([
      ["1", "begin", "Faith"], ["2", "single", "Hold"],
    ])
    expect(written[1].lyric[0].syllabic).toBe("end")
    expect(written[2].lyric[0]).toHaveProperty("extend")
  })
})

describe("credits and metadata", () => {
  it("multi-line composer is in both creator and credit; empty lyricist is skipped", () => {
    const score = makeScore({
      parts: [[[note(1)]]],
      overrides: { title: "Great", composer: "William M. Runyan\narr. Rafael Griffin", footerText: "(c) me" },
    })
    const { doc, xml } = exportScore(score)
    expect(doc.identification.creator).toHaveLength(1)
    expect(doc.identification.creator[0]["#text"]).toBe("William M. Runyan\narr. Rafael Griffin")
    const composerCredit = doc.credit.find((credit: Node) => credit["credit-type"] === "composer")
    expect(composerCredit["credit-words"].map((words: Node) => words["#text"])).toEqual(["William M. Runyan", "arr. Rafael Griffin"])
    expect(xml).not.toContain("lyricist")
    expect(doc.work["work-title"]).toBe("Great")
    expect(doc.identification.encoding.software).toBe("Fonata")
    expect(doc.credit.some((credit: Node) => credit["credit-type"] === "rights")).toBe(true)
  })
})

describe("Fonata-only settings are not written", () => {
  it("no namespace, no bezier, no colours, no watermark credit", () => {
    const score = makeScore({ parts: [[[note(1)]]] })
    score.parts[0].color = "#ff0000"
    const { xml } = exportScore(score)
    expect(xml).not.toMatch(/xmlns|bezier|#ff0000|Created with Fonata/)
    expect(xml).toContain("<voice>1</voice>")
  })
})

describe("whole-score checks", () => {
  const sampleDirectory = resolve(__dirname, "../../../sample")
  const sampleFiles = readdirSync(sampleDirectory).filter((name) => /\.(fonata|notangka)$/.test(name))

  // Invariant: export keeps every bar's stored length. (Hand-edited scores may hold short or long
  // bars the editor flags; those must come out as stored, not "fixed".)
  const check = (score: Score, label: string) => {
    const includedPartIds = score.parts.map((part) => part.id)
    const { doc } = exportScore(score, DEFAULT_PREFS, includedPartIds)
    expect(doc["@_version"], label).toBe("4.0")
    expect(doc.part).toHaveLength(score.parts.length)
    let fullBars = 0
    doc.part.forEach((part: Node, partIndex: number) => {
      expect(part.measure, label).toHaveLength(score.measureProperties.length)
      const divisions = Number(part.measure[0].attributes.divisions)
      part.measure.forEach((measure: Node, measureIndex: number) => {
        const storedNotes = score.parts[partIndex].measures[measureIndex].notes
        if (storedNotes.length === 0) return
        const stored = storedNotes.reduce((total, storedNote) => total + noteTicks(storedNote, divisions), 0)
        const written = (measure.note ?? [])
          .filter((entry: Node) => entry.chord === undefined)
          .reduce((total: number, entry: Node) => total + Number(entry.duration), 0)
        expect(written, `${label} part ${partIndex} bar ${measureIndex}`).toBe(stored)
        const expected = expectedMeasureLength(score, measureIndex)
        if (written === (4 * divisions * expected.numerator) / expected.denominator) fullBars++
      })
    })
    expect(fullBars, label).toBeGreaterThan(0)
  }

  it("DEMO_SCORE exports well-formed XML with consistent bars", () => {
    check(DEMO_SCORE, "DEMO_SCORE")
  })

  it.each(sampleFiles)("%s exports well-formed XML with consistent bars", (name) => {
    const result = parseNotangka(readFileSync(resolve(sampleDirectory, name), "utf8"))
    if (result.kind === "hard-failure") return
    check(result.score, name)
  })
})
