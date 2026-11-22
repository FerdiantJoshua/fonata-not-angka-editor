import { describe, it, expect } from "vitest"
import { PART_COLOR_MAP } from "@/src/model"
import { DEMO_SCORE } from "@/src/model/demo-score"
import { scoreSchema } from "../../score-schema"
import { readMusicXml } from "./read"
import { scanMusicXml } from "./scan"
import { buildScoreFromMusicXml, type ImportChoices } from "./build"
import type { Score } from "@/src/model"
import { DEMO_XML, FOREIGN_MXL } from "./test-fixtures"


function note(step: string, octave: number, type = "quarter", extra = "", duration = 1): string {
  return `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>${duration}</duration><voice>1</voice><type>${type}</type>${extra}</note>`
}

// Quarter rests to complete a 4/4 bar, so a short bar is not read as a pickup.
const pad = (count: number) => "<note><rest/><duration>1</duration><voice>1</voice><type>quarter</type></note>".repeat(count)

function partXml(id: string, body: string, attributes = "<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>"): string {
  return `<part id="${id}"><measure number="1">${attributes}${body}</measure></part>`
}

function fileXml(names: string[], bodies: string[], head = ""): string {
  const list = names.map((name, index) => `<score-part id="P${index + 1}"><part-name>${name}</part-name></score-part>`).join("")
  const parts = names.map((_, index) => partXml(`P${index + 1}`, bodies[index])).join("")
  return `<score-partwise version="3.1">${head}<part-list>${list}</part-list>${parts}</score-partwise>`
}

function build(xml: string | Uint8Array, overrides: Partial<ImportChoices> = {}, fileName = "song.musicxml"): { score: Score; report: string[]; exportPrefs: unknown } {
  const scan = scanMusicXml(readMusicXml(xml))
  const choices: ImportChoices = {
    keyName: scan.defaultKeyName, tonicMode: scan.defaultTonicMode, baseOctave: 4,
    candidates: scan.candidates.map((candidate) => ({
      id: candidate.id, included: candidate.includedByDefault, name: candidate.defaultName, octaveShift: 0,
    })),
    ...overrides,
  }
  const result = buildScoreFromMusicXml(scan, choices, DEMO_SCORE, fileName)
  return { score: result.score, report: result.report.map((line) => line.text), exportPrefs: result.exportPrefs }
}

const shapeOf = (score: Score, partIndex = 0, measureIndex = 0) =>
  score.parts[partIndex].measures[measureIndex].notes.map((entry) =>
    entry.type === "note" ? `${entry.degree}${entry.accidental === "sharp" ? "#" : entry.accidental === "flat" ? "b" : ""}@${entry.octave}`
      : entry.type === "dot" ? "." : "r")

const FIXTURE = DEMO_XML

describe("the fixture", () => {
  it("builds a schema-valid 4-part score with 41 bars", () => {
    const { score, report } = build(FIXTURE)
    expect(scoreSchema.safeParse(score).success).toBe(true)
    expect(score.parts).toHaveLength(4)
    expect(score.measureProperties).toHaveLength(41)
    expect(score.parts.every((part) => part.measures.length === 41)).toBe(true)
    expect(score.title).toBe("Demo Score")
    expect(score.keySignature).toEqual({ type: "fourths", value: 1 })   // F
    expect(report).toBeDefined()
  })

  it("builds a compressed MuseScore choir + piano score: 7 parts, 64 bars, A, key change in bar 54", () => {
    const { score, report } = build(FOREIGN_MXL, {}, "Meraja Dalam Hatiku.mxl")
    expect(scoreSchema.safeParse(score).success).toBe(true)
    expect(score.parts).toHaveLength(7)
    expect(score.measureProperties).toHaveLength(64)
    expect(score.title).toBe("Meraja Dalam Hatiku")
    expect(score.composer).toBe("Isidor L.D.")
    expect(score.keySignature).toEqual({ type: "fifths", value: 3 })   // A
    expect(score.chords.length).toBeGreaterThan(0)
    expect(report).toEqual([
      "1 key change kept the tonic mode already in force, in bar 54",
      "15 system or page breaks were ignored",
    ])
  })

  it("reads <time-modification> and reports a ratio Fonata can't hold, with its bar", () => {
    const triplet = (step: string) => note(step, 4, "eighth", "<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>", 1)
    const odd = (step: string) => note(step, 4, "16th", "<time-modification><actual-notes>13</actual-notes><normal-notes>16</normal-notes></time-modification>", 3)
    const attributes = "<attributes><divisions>3</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>"
    const quarterRests = "<note><rest/><duration>3</duration><voice>1</voice><type>quarter</type></note>".repeat(3)   // full bar, so not a pickup
    const bar1 = `${triplet("C")}${triplet("D")}${triplet("E")}${quarterRests}`
    const xml = fileXml(["S"], [bar1]).replace(/<attributes>.*?<\/attributes>/, attributes)
    const { score } = build(xml)
    expect(score.parts[0].measures[0].notes[0].tuplet?.ratio).toEqual({ actual: 3, normal: 2 })
    const oddXml = fileXml(["S"], [`${odd("C")}${quarterRests}`]).replace(/<attributes>.*?<\/attributes>/, attributes)
    expect(build(oddXml).report).toEqual(["1 tuplet Fonata can't hold (ratio or nesting) became plain notes, in bar 1"])
  })
})

describe("imported part properties", () => {
  it("gives a part named T the tenor colour", () => {
    const { score } = build(fileXml(["Tenor"], [note("C", 4)]), {
      candidates: [{ id: "0:1:1", included: true, name: "T", octaveShift: 0 }],
    })
    expect(score.parts[0].name).toBe("T")
    expect(score.parts[0].color).toBe(PART_COLOR_MAP.T)
  })

  it("turns voices into parts, never into Note.voice", () => {
    const body = `${note("C", 4)}<backup><duration>1</duration></backup>${note("E", 3).replace("<voice>1</voice>", "<voice>2</voice>")}`
    const { score } = build(fileXml(["Piano"], [body]))
    expect(score.parts).toHaveLength(2)
    expect(score.parts.flatMap((part) => part.measures.flatMap((measure) => measure.notes.map((entry) => entry.voice)))).toEqual(
      Array(score.parts.flatMap((part) => part.measures.flatMap((measure) => measure.notes)).length).fill(1),
    )
  })
})

describe("title and credits", () => {
  it("keeps both lines of a multi-line composer", () => {
    const head = '<identification><creator type="composer">William Runyan\n   arr. Rafael Griffin</creator></identification>'
    const { score } = build(fileXml(["S"], [note("C", 4)], head))
    expect(score.composer).toBe("William Runyan\narr. Rafael Griffin")
  })

  it("falls back to the file name when there is no title", () => {
    expect(build(fileXml(["S"], [note("C", 4)]), {}, "hymn-12.musicxml").score.title).toBe("hymn-12")
  })
})

describe("layout and display", () => {
  it("ignores breaks and says how many", () => {
    const body = `<print new-system="yes"/>${note("C", 4)}`
    const { score, report } = build(fileXml(["S"], [body]))
    expect(score.lineBreaks).toEqual([])
    expect(report).toContain("1 system or page break was ignored")
  })
})

describe("slurs, lyrics and articulations", () => {
  const slurBody = (startExtra: string, stopExtra: string) =>
    note("C", 4, "quarter", `<notations>${startExtra}</notations>`) + note("D", 4, "quarter", `<notations>${stopExtra}</notations>`) + pad(2)

  it("stores a below slur facing below", () => {
    const { score } = build(fileXml(["S"], [slurBody('<slur type="start" number="1" placement="below"/>', '<slur type="stop" number="1"/>')]))
    expect(score.slurs).toHaveLength(1)
    expect(score.slurs[0].direction).toBe("below")
  })

  it("drops a slur with no end and reports its bar", () => {
    const { score, report } = build(fileXml(["S"], [slurBody('<slur type="start" number="1"/>', "")]))
    expect(score.slurs).toHaveLength(0)
    expect(report).toContain("1 slur with no matching end was dropped, in bar 1")
  })

  it("makes one verse per lyric number", () => {
    const lyric = (number: number, text: string, syllabic = "single") => `<lyric number="${number}"><syllabic>${syllabic}</syllabic><text>${text}</text></lyric>`
    const body = note("C", 4, "quarter", lyric(1, "Glo", "begin") + lyric(2, "One")) + note("D", 4, "quarter", lyric(1, "ry", "end"))
    const { score } = build(fileXml(["S"], [body]))
    const [first, second] = score.parts[0].lyricLines
    expect(score.parts[0].lyricLines).toHaveLength(2)
    const ids = score.parts[0].measures[0].notes.filter((entry) => entry.type === "note").map((entry) => entry.id)
    expect(first.syllables[ids[0]]).toEqual({ text: "Glo", connector: "hyphen" })
    expect(first.syllables[ids[1]]).toEqual({ text: "ry", connector: "none" })
    expect(second.syllables[ids[0]].text).toBe("One")
  })

  it("turns accent, staccato, tenuto and fermata into marks and counts the rest", () => {
    const body = note("C", 4, "quarter", "<notations><articulations><accent/><tenuto/><strong-accent/></articulations><fermata/></notations>") + pad(3)
    const { score, report } = build(fileXml(["S"], [body]))
    expect(score.parts[0].measures[0].notes[0].articulations).toEqual(["accent", "tenuto", "fermata"])
    expect(report).toContain("1 articulation or ornament Fonata has no mark for was dropped, in bar 1")
  })
})

describe("measures", () => {
  const twoBars = (first: string, second: string, attributes = "<attributes><divisions>1</divisions><time><beats>3</beats><beat-type>4</beat-type></time></attributes>") =>
    `<score-partwise><part-list><score-part id="P1"><part-name>S</part-name></score-part></part-list><part id="P1">` +
    `<measure number="0" implicit="yes">${attributes}${first}</measure><measure number="1">${second}</measure></part></score-partwise>`

  it("makes an implicit first bar a pickup", () => {
    const { score } = build(twoBars(note("G", 4), note("C", 5, "half", "", 2) + note("D", 5)))
    expect(score.measureProperties[0].partialLength).toEqual({ numerator: 1, denominator: 4 })
    expect(shapeOf(score, 0, 0)).toEqual(["5@0"])
  })

  it("sets a key change with the tonic mode in force", () => {
    const first = "<attributes><divisions>1</divisions><key><fifths>0</fifths><mode>minor</mode></key><time><beats>3</beats><beat-type>4</beat-type></time></attributes>"
    const second = "<attributes><key><fifths>2</fifths></key></attributes>"
    const xml = `<score-partwise><part-list><score-part id="P1"><part-name>S</part-name></score-part></part-list><part id="P1">` +
      `<measure number="1">${first}${note("A", 3, "half", "", 2)}${note("B", 3)}</measure>` +
      `<measure number="2">${second}${note("D", 4, "half", "", 2)}${note("E", 4)}</measure></part></score-partwise>`
    const { score } = build(xml)
    expect(score.tonicMode).toBe("la")
    expect(score.measureProperties[1].keyChange).toEqual({ key: "D", tonicMode: "la" })
    expect(shapeOf(score, 0, 1)[0]).toBe("1@0")    // D is the tonic of D major
  })

  it("reads final, double and repeat barlines, with a repeat count", () => {
    const bar = (style: string, repeat = "") => `<barline location="right"><bar-style>${style}</bar-style>${repeat}</barline>`
    const body = note("C", 4, "whole", "", 4)
    const xml = `<score-partwise><part-list><score-part id="P1"><part-name>S</part-name></score-part></part-list><part id="P1">` +
      `<measure number="1"><attributes><divisions>1</divisions></attributes>${body}${bar("light-light")}</measure>` +
      `<measure number="2">${body}${bar("light-heavy", '<repeat direction="backward" times="3"/>')}</measure>` +
      `<measure number="3">${body}${bar("light-heavy")}</measure></part></score-partwise>`
    const { score } = build(xml)
    expect(score.measureProperties.map((property) => property.barlineEnd)).toEqual(["double", "normal", "final"])
    expect(score.measureProperties[1]).toMatchObject({ repeatEnd: true, repetitionCount: 3 })
  })

  it("makes a volta from first and second endings", () => {
    const body = note("C", 4, "whole", "", 4)
    const ending = (number: string, type: string, location: string) => `<barline location="${location}"><ending number="${number}" type="${type}"/></barline>`
    const xml = `<score-partwise><part-list><score-part id="P1"><part-name>S</part-name></score-part></part-list><part id="P1">` +
      `<measure number="1"><attributes><divisions>1</divisions></attributes>${ending("1", "start", "left")}${body}${ending("1", "stop", "right")}</measure>` +
      `<measure number="2">${ending("2", "start", "left")}${body}${ending("2", "discontinue", "right")}</measure></part></score-partwise>`
    const { score } = build(xml)
    expect(score.voltas.map(({ startIndex, endIndex, text }) => ({ startIndex, endIndex, text }))).toEqual([
      { startIndex: 0, endIndex: 0, text: "1." }, { startIndex: 1, endIndex: 1, text: "2." },
    ])
  })
})

describe("chords and divisi", () => {
  it("makes a foreign chord's highest pitch the host", () => {
    const chord = (step: string, octave: number) => `<note><chord/><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`
    const body = note("E", 4) + chord("C", 4) + chord("G", 4)
    const { score } = build(fileXml(["S"], [body]))
    const first = score.parts[0].measures[0].notes[0]
    expect([first.degree, first.divisi?.map((pitch) => pitch.degree)]).toEqual([5, [3, 1]])
  })

  it("keeps the file's order in a file Fonata wrote", () => {
    const chord = (step: string) => `<note><chord/><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`
    const head = "<identification><encoding><software>Fonata</software></encoding></identification>"
    const { score } = build(fileXml(["S"], [note("E", 4) + chord("C") + chord("G") + pad(3)], head))
    const first = score.parts[0].measures[0].notes[0]
    expect([first.degree, first.divisi?.map((pitch) => pitch.degree)]).toEqual([3, [1, 5]])
  })

  it("drops the lowest pitch of a four-note chord and reports it", () => {
    const chord = (step: string) => `<note><chord/><pitch><step>${step}</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`
    const { score, report } = build(fileXml(["S"], [note("C", 4) + chord("E") + chord("G") + chord("B") + pad(3)]))
    expect(score.parts[0].measures[0].notes[0].divisi).toHaveLength(2)
    expect(report).toContain("1 chord with more than 3 pitches lost its lowest pitch, in bar 1")
  })
})

describe("export prefs", () => {
  it("records the chosen shift and the staff's clef", () => {
    const attributes = "<attributes><divisions>1</divisions><clef><sign>F</sign><line>4</line></clef></attributes>"
    const xml = fileXml(["B"], [note("C", 3)]).replace(/<attributes>.*?<\/attributes>/, attributes)
    const { exportPrefs, score } = build(xml, { candidates: [{ id: "0:1:1", included: true, name: "B", octaveShift: -1 }] })
    expect(exportPrefs).toEqual({ musicxml: { baseOctave: 4, format: "mxl", parts: { [score.parts[0].id]: { octaveShift: -1, clef: "bass" } } } })
  })
})
