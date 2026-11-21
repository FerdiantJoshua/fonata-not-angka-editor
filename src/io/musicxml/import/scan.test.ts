import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { readMusicXml } from "./read"
import { scanMusicXml } from "./scan"
import { DEMO_XML, FOREIGN_MXL } from "./test-fixtures"


const FIXTURE = DEMO_XML

const NOTE_C4 = "<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>"

function partXml(id: string, body = NOTE_C4, attributes = "<attributes><divisions>1</divisions></attributes>"): string {
  return `<part id="${id}"><measure number="1">${attributes}${body}</measure></part>`
}

function fileXml(names: string[], bodies: string[] = [], attributes?: string): string {
  const list = names.map((name, index) => `<score-part id="P${index + 1}"><part-name>${name}</part-name></score-part>`).join("")
  const parts = names.map((_, index) => partXml(`P${index + 1}`, bodies[index], index === 0 ? attributes : undefined)).join("")
  return `<score-partwise version="3.1"><part-list>${list}</part-list>${parts}</score-partwise>`
}

const scan = (xml: string | Uint8Array) => scanMusicXml(readMusicXml(xml))

describe("part candidates", () => {
  it("lists the demo score's four parts as one candidate each, in order", () => {
    const result = scan(FIXTURE)
    expect(result.candidates.map((candidate) => candidate.defaultName)).toEqual(["Soprano", "Alto", "Tenor", "Bass"])
    expect(result.candidates.map((candidate) => [candidate.staff, candidate.voice])).toEqual([[1, 1], [1, 1], [1, 1], [1, 1]])
    expect(result.candidates.every((candidate) => candidate.includedByDefault)).toBe(true)
    expect(result.candidates[2].clef).toBe("bass")
    expect(result.measureCount).toBe(41)
  })

  it("lists a compressed MuseScore choir + piano score as seven candidates in order", () => {
    const result = scan(FOREIGN_MXL)
    expect(result.candidates.map((candidate) => [candidate.staff, candidate.voice])).toEqual([[1, 1], [1, 1], [1, 2], [1, 1], [1, 2], [1, 1], [2, 5]])
    expect(result.candidates.map((candidate) => candidate.defaultName)).toEqual([
      "Descant.", "Women voice 1", "Women voice 2", "Men voice 1", "Men voice 2", "Piano staff 1", "Piano staff 2",
    ])
    expect(result.candidates.map((candidate) => candidate.clef)).toEqual(["treble", "treble", "treble", "bass", "bass", "treble", "bass"])
    expect(result.measureCount).toBe(64)
    expect(result.defaultKeyName).toBe("A")
  })

  it("names one candidate per single-voice part after the part", () => {
    const result = scan(fileXml(["S", "A", "T", "B"]))
    expect(result.candidates.map((candidate) => candidate.defaultName)).toEqual(["S", "A", "T", "B"])
  })

  it("includes the first ten and leaves the rest out", () => {
    const result = scan(fileXml(Array.from({ length: 12 }, (_, index) => `P${index}`)))
    expect(result.candidates).toHaveLength(12)
    expect(result.candidates.filter((candidate) => candidate.includedByDefault)).toHaveLength(10)
    expect(result.candidates[10].includedByDefault).toBe(false)
  })

  it("keeps a chord as one event with all its pitches, and drops grace notes with a report entry", () => {
    const body = `${NOTE_C4}
      <note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>
      <note><grace/><pitch><step>D</step><octave>4</octave></pitch><voice>1</voice><type>eighth</type></note>`
    const result = scan(fileXml(["S"], [body]))
    const events = result.candidates[0].eventsByMeasure[0]
    expect(events).toHaveLength(1)
    expect(events[0].pitches.map((pitch) => pitch.step)).toEqual(["C", "E"])
    expect(result.candidates[0].issues).toEqual([{ kind: "graceNote", measureIndex: 0, count: 1 }])
  })

  it("places a second voice back at the bar start using <backup>", () => {
    const body = `${NOTE_C4}
      <backup><duration>1</duration></backup>
      <note><pitch><step>E</step><octave>3</octave></pitch><duration>1</duration><voice>2</voice><type>quarter</type></note>`
    const result = scan(fileXml(["Piano"], [body]))
    expect(result.candidates.map((candidate) => candidate.eventsByMeasure[0][0].startTicks)).toEqual([0, 0])
  })
})

describe("key and tonic mode prefill", () => {
  it("reads a minor mode element as La", () => {
    const result = scan(fileXml(["S"], undefined, "<attributes><divisions>1</divisions><key><fifths>0</fifths><mode>minor</mode></key></attributes>"))
    expect(result.defaultKeyName).toBe("C")
    expect(result.defaultTonicMode).toBe("la")
  })

  it("prefills C and Do when the file has no key", () => {
    const result = scan(fileXml(["S"]))
    expect(result.firstKey).toBeNull()
    expect(result.defaultKeyName).toBe("C")
    expect(result.defaultTonicMode).toBe("do")
  })

  it("guesses La when the bass ends on the relative minor's tonic and there is no mode", () => {
    const aNote = "<note><pitch><step>A</step><octave>2</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>"
    const result = scan(fileXml(["S", "B"], [NOTE_C4, aNote], "<attributes><divisions>1</divisions><key><fifths>0</fifths></key></attributes>"))
    expect(result.defaultTonicMode).toBe("la")
  })

  it("reads the fixture's key as F", () => {
    expect(scan(FIXTURE).defaultKeyName).toBe("F")
  })
})

describe("file facts", () => {
  it("spots a file Fonata wrote", () => {
    const xml = fileXml(["S"]).replace("<part-list>", "<identification><encoding><software>Fonata</software></encoding></identification><part-list>")
    expect(scan(xml).isFonataFile).toBe(true)
    expect(scan(FOREIGN_MXL).isFonataFile).toBe(false)
    expect(scan(FIXTURE).isFonataFile).toBe(true)
  })

  it("counts system and page breaks once for the file", () => {
    const body = `<print new-system="yes"/>${NOTE_C4}`
    expect(scan(fileXml(["S", "A"], [body, body])).breakCount).toBe(1)
  })

  it("keeps a sorted list of written pitches per candidate for the dot-range hint", () => {
    const body = `${NOTE_C4}<note><pitch><step>G</step><octave>5</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>`
    expect(scan(fileXml(["S"], [body])).candidates[0].diatonic).toEqual([4 * 7, 5 * 7 + 4])
  })
})
