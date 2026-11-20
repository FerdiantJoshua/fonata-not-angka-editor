import { describe, it, expect } from "vitest"
import { CHORD_TICKS_PER_QUARTER } from "@/src/model/accessors"
import { DEMO_SCORE } from "@/src/model/demo-score"
import type { Score } from "@/src/model"
import { buildScoreFromMusicXml, type ImportChoices } from "./build"
import { readMusicXml } from "./read"
import { scanMusicXml } from "./scan"

const NOTE = (voice = 1, staff = 1, step = "C") =>
  `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>${voice}</voice><type>quarter</type><staff>${staff}</staff></note>`
const FOUR = (voice = 1, staff = 1) => NOTE(voice, staff) + NOTE(voice, staff, "D") + NOTE(voice, staff, "E") + NOTE(voice, staff, "F")

const ATTRIBUTES = "<attributes><divisions>1</divisions><staves>2</staves><time><beats>4</beats><beat-type>4</beat-type></time></attributes>"

// Bars of the one part "P1". Each entry is the inside of a <measure>.
function file(bars: string[], head = ""): string {
  const measures = bars.map((bar, index) => `<measure number="${index + 1}">${index === 0 ? ATTRIBUTES : ""}${bar}</measure>`).join("")
  return `<score-partwise>${head}<part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${measures}</part></score-partwise>`
}

const direction = (inner: string, extra = "") => `<direction><direction-type>${inner}</direction-type>${extra}</direction>`

function build(xml: string, include: (id: string) => boolean = () => true): { score: Score; report: string[] } {
  const scan = scanMusicXml(readMusicXml(xml))
  const choices: ImportChoices = {
    keyName: "C", tonicMode: "do", baseOctave: 4,
    candidates: scan.candidates.map((candidate) => ({
      id: candidate.id, included: include(candidate.id), name: candidate.defaultName, octaveShift: 0,
    })),
  }
  const result = buildScoreFromMusicXml(scan, choices, DEMO_SCORE, "x.musicxml")
  return { score: result.score, report: result.report.map((line) => line.text) }
}

const noteIdAt = (score: Score, partIndex: number, measureIndex: number, noteIndex: number) =>
  score.parts[partIndex].measures[measureIndex].notes[noteIndex].id

describe("anchoring", () => {
  it("places a dynamic in the band of the voice it is on", () => {
    // Staff 1 holds voices 1 and 2: the dynamic names voice 2.
    const bar = `${FOUR(1)}<backup><duration>4</duration></backup>${FOUR(2)}` + direction("<dynamics><p/></dynamics>", "<voice>2</voice><staff>1</staff>")
    const { score } = build(file([bar]))
    const dynamic = score.annotations.find((annotation) => annotation.type === "dynamic")!
    expect(dynamic.partId).toBe(score.parts[1].id)
    expect(dynamic.value).toBe("p")
  })

  it("anchors to the note sounding at its time", () => {
    const bar = NOTE() + direction("<dynamics><f/></dynamics>", "<staff>1</staff>") + NOTE(1, 1, "D") + NOTE(1, 1, "E") + NOTE(1, 1, "F")
    const { score } = build(file([bar]))
    expect(score.annotations[0].noteId).toBe(noteIdAt(score, 0, 0, 1))
  })

  it("drops a direction on a staff with no included candidate and counts it", () => {
    const bar = `${FOUR(1, 1)}<backup><duration>4</duration></backup>${FOUR(2, 2)}` + direction("<dynamics><mf/></dynamics>", "<staff>2</staff>")
    const { score, report } = build(file([bar]), (id) => id === "0:1:1")
    expect(score.annotations).toHaveLength(0)
    expect(report).toContain("1 direction on a staff you didn't include was dropped, in bar 1")
  })
})

describe("dynamics, hairpins and tempo", () => {
  it("turns a dynamic Fonata doesn't offer into text and reports it", () => {
    const bar = FOUR() + direction("<dynamics><fp/></dynamics>", "<staff>1</staff>")
    const { score, report } = build(file([bar]))
    expect(score.annotations[0]).toMatchObject({ type: "text", value: "fp" })
    expect(report).toContain("1 dynamic Fonata doesn't offer became text, in bar 1")
  })

  it("spans a crescendo from its first note to the last note before its stop", () => {
    const bar1 = direction('<wedge type="crescendo" number="1"/>', "<staff>1</staff>") + FOUR()
    const bar2 = FOUR() + direction('<wedge type="stop" number="1"/>', "<staff>1</staff>")
    const { score } = build(file([bar1, bar2]))
    const hairpin = score.annotations.find((annotation) => annotation.type === "hairpin")!
    expect(hairpin.value).toBe("cresc")
    expect(hairpin.noteId).toBe(noteIdAt(score, 0, 0, 0))
    expect(hairpin.endNoteId).toBe(noteIdAt(score, 0, 1, 3))
  })

  it("uses the first tempo as the score tempo and later ones as tempo changes", () => {
    const metronome = (bpm: number) => direction(`<metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome>`, "<staff>1</staff>")
    const { score } = build(file([metronome(72) + FOUR(), FOUR(), metronome(96) + FOUR()]))
    expect(score.tempo.bpm).toBe(72)
    const change = score.annotations.find((annotation) => annotation.type === "tempoChange")!
    expect(change.value).toBe("96")
    expect(change.measureIndex).toBe(2)
    expect(change.partId).toBeNull()
  })

  it("keeps the words beside the first tempo as its label", () => {
    // Fonata and MuseScore both write the words and the metronome as two direction-types of one <direction>.
    const bar = direction("<words>Allegro</words></direction-type><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome>") + FOUR()
    const { score } = build(file([bar]))
    expect(score.tempo).toMatchObject({ bpm: 120, label: "Allegro" })
  })
})

describe("navigation, text and rehearsal", () => {
  it("reads D.C. al fine words, ignoring case and spacing", () => {
    const { score } = build(file([FOUR() + direction("<words>D.C. al fine</words>", "<staff>1</staff>")]))
    expect(score.annotations).toMatchObject([{ type: "navigation", value: "D.C. al Fine", partId: null }])
  })

  it("reads segno and coda signs", () => {
    const { score } = build(file([direction("<segno/>") + FOUR(), direction("<coda/>") + FOUR()]))
    expect(score.annotations.map((annotation) => annotation.value)).toEqual(["segno", "coda"])
  })

  it("keeps other words as italic text", () => {
    const { score } = build(file([FOUR() + direction('<words font-style="italic">rit.</words>', "<staff>1</staff>")]))
    expect(score.annotations[0]).toMatchObject({ type: "text", value: "rit.", italic: true })
  })

  it("brings an exported modulation cue back as text", () => {
    const { score } = build(file([direction("<words>5/</words>", "<staff>1</staff>") + FOUR()]))
    expect(score.annotations[0]).toMatchObject({ type: "text", value: "5/" })
  })

  it("cuts a rehearsal mark to 4 characters and keeps one per bar", () => {
    const bar = direction("<rehearsal>ABCDEFG</rehearsal>") + direction("<rehearsal>B</rehearsal>") + FOUR()
    const { score, report } = build(file([bar]))
    expect(score.annotations.map((annotation) => annotation.value)).toEqual(["ABCD"])
    expect(report).toContain("1 second rehearsal mark in a bar was dropped, in bar 1")
  })
})

describe("chord symbols", () => {
  const harmony = (inner: string, offset = "") => `<harmony>${inner}${offset}</harmony>`

  it("rebuilds an exported chord from its root, kind text and bass", () => {
    const inner = '<root><root-step>F</root-step><root-alter>1</root-alter></root><kind text="m7b5">half-diminished</kind><bass><bass-step>A</bass-step></bass>'
    const { score } = build(file([harmony(inner) + FOUR()]))
    expect(score.chords).toMatchObject([{ measureIndex: 0, tickOffset: 0, text: "F#m7b5/A" }])
  })

  it("builds a foreign chord without text from the standard suffix", () => {
    const inner = "<root><root-step>G</root-step></root><kind>dominant</kind>"
    const { score } = build(file([FOUR() , harmony(inner) + FOUR()]))
    expect(score.chords[0].text).toBe("G7")
  })

  it("puts a chord at its beat, offset included, in chord units", () => {
    const inner = "<root><root-step>C</root-step></root><kind>major</kind>"
    const bar = NOTE() + harmony(inner, "<offset>0</offset>") + NOTE(1, 1, "D") + harmony(inner.replace("C", "D"), "") + NOTE(1, 1, "E") + NOTE(1, 1, "F")
    const { score } = build(file([bar]))
    expect(score.chords.map((chord) => chord.tickOffset)).toEqual([CHORD_TICKS_PER_QUARTER, 2 * CHORD_TICKS_PER_QUARTER])
  })

  it("keeps the first chord when two share a beat", () => {
    const first = "<root><root-step>C</root-step></root><kind>major</kind>"
    const second = "<root><root-step>D</root-step></root><kind>major</kind>"
    const { score, report } = build(file([harmony(first) + harmony(second) + FOUR()]))
    expect(score.chords.map((chord) => chord.text)).toEqual(["C"])
    expect(report).toContain("1 chord symbol on a beat that already had one was dropped, in bar 1")
  })
})
