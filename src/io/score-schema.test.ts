import { describe, it, expect } from "vitest"
import { scoreSchema } from "./score-schema"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"

function validScore() {
  const part = makeTestPart("s", "S", 4)
  return makeTestScore([part])
}

describe("scoreSchema — barlineEnd / repeat fields", () => {
  it("rejects the retired repeatOpen barline value", () => {
    const score = validScore()
    score.measureProperties[0] = { ...score.measureProperties[0], barlineEnd: "repeatOpen" as never }
    expect(scoreSchema.safeParse(score).success).toBe(false)
  })

  it("rejects repetitionCount: 0", () => {
    const score = validScore()
    score.measureProperties[0] = { ...score.measureProperties[0], repeatEnd: true, repetitionCount: 0 }
    expect(scoreSchema.safeParse(score).success).toBe(false)
  })

  it("rejects a negative repetitionCount", () => {
    const score = validScore()
    score.measureProperties[0] = { ...score.measureProperties[0], repeatEnd: true, repetitionCount: -3 }
    expect(scoreSchema.safeParse(score).success).toBe(false)
  })

  it("accepts a valid positive repetitionCount", () => {
    const score = validScore()
    score.measureProperties[0] = { ...score.measureProperties[0], repeatEnd: true, repetitionCount: 3 }
    expect(scoreSchema.safeParse(score).success).toBe(true)
  })
})

describe("scoreSchema — midBarBreaks (3.11)", () => {
  const midBarBreak = { measureIndex: 0, eighthOffset: 6, kind: "page", barline: "double" }
  const parse = (midBarBreaks: unknown) => scoreSchema.safeParse({ ...validScore(), midBarBreaks })

  it("fills a 3.10 score with no breaks", () => {
    const { midBarBreaks: _omitted, ...older } = validScore()
    expect(scoreSchema.parse(older).midBarBreaks).toEqual([])
  })
  it("round-trips a break", () => {
    expect(parse([midBarBreak]).data?.midBarBreaks).toEqual([midBarBreak])
  })
  it("rejects two breaks in one bar", () => {
    expect(parse([midBarBreak, { ...midBarBreak, eighthOffset: 2 }]).success).toBe(false)
  })
  it("rejects a bar past the end", () => {
    expect(parse([{ ...midBarBreak, measureIndex: 99 }]).success).toBe(false)
  })
})

describe("scoreSchema — voltas", () => {
  it("rejects an inverted range", () => {
    const score = validScore()
    score.voltas = [{ id: "v1", startIndex: 2, endIndex: 1, text: "1." }]
    expect(scoreSchema.safeParse(score).success).toBe(false)
  })

  it("rejects an out-of-range endIndex", () => {
    const score = validScore()
    score.voltas = [{ id: "v1", startIndex: 0, endIndex: 99, text: "1." }]
    expect(scoreSchema.safeParse(score).success).toBe(false)
  })

  it("rejects an overlapping pair", () => {
    const score = validScore()
    score.voltas = [
      { id: "v1", startIndex: 0, endIndex: 2, text: "1." },
      { id: "v2", startIndex: 1, endIndex: 3, text: "2." },
    ]
    expect(scoreSchema.safeParse(score).success).toBe(false)
  })

  it("accepts adjacent, non-overlapping voltas", () => {
    const score = validScore()
    score.voltas = [
      { id: "v1", startIndex: 0, endIndex: 1, text: "1." },
      { id: "v2", startIndex: 2, endIndex: 3, text: "2." },
    ]
    expect(scoreSchema.safeParse(score).success).toBe(true)
  })
})

describe("scoreSchema — partialLength (v3.4)", () => {
  it("defaults a missing partialLength to null (3.3 file)", () => {
    const score = validScore()
    const legacy = {
      ...score,
      measureProperties: score.measureProperties.map((mp) => {
        const { partialLength: _omitted, ...rest } = mp
        return rest
      }),
    }
    const result = scoreSchema.safeParse(legacy)
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.measureProperties.every((mp) => mp.partialLength === null)).toBe(true)
  })

  it("accepts {2,4}", () => {
    const score = validScore()
    score.measureProperties[0] = { ...score.measureProperties[0], partialLength: { numerator: 2, denominator: 4 } }
    const result = scoreSchema.safeParse(score)
    expect(result.success).toBe(true)
    if (result.success) expect(result.data.measureProperties[0].partialLength).toEqual({ numerator: 2, denominator: 4 })
  })

  it("rejects a denominator outside {2,4,8,16,32}", () => {
    const score = validScore()
    score.measureProperties[0] = { ...score.measureProperties[0], partialLength: { numerator: 2, denominator: 3 } as never }
    expect(scoreSchema.safeParse(score).success).toBe(false)
  })
})

describe("scoreSchema — change label style (3.6)", () => {
  it("accepts changes with no style fields and keeps them absent", () => {
    const score = validScore()
    score.measureProperties[1] = {
      ...score.measureProperties[1],
      keyChange: { key: "E", tonicMode: "do" },
      timeSignatureChange: { numerator: 3, denominator: 4 },
    }
    const result = scoreSchema.safeParse(score)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.measureProperties[1].keyChange).toEqual({ key: "E", tonicMode: "do" })
      expect(result.data.measureProperties[1].timeSignatureChange).toEqual({ numerator: 3, denominator: 4 })
    }
  })

  it("accepts boolean styles", () => {
    const score = validScore()
    score.measureProperties[1] = { ...score.measureProperties[1], keyChange: { key: "E", tonicMode: "do", italic: false, bold: true } }
    expect(scoreSchema.safeParse(score).success).toBe(true)
  })

  it("rejects a non-boolean bold", () => {
    const score = validScore()
    score.measureProperties[1] = { ...score.measureProperties[1], timeSignatureChange: { numerator: 3, denominator: 4, bold: "yes" as never } }
    expect(scoreSchema.safeParse(score).success).toBe(false)
  })
})

describe("scoreSchema — divisi (3.7)", () => {
  function scoreWithNote(overrides: Record<string, unknown>) {
    const score = validScore()
    const [first, ...rest] = score.parts[0].measures[0].notes
    score.parts[0].measures[0].notes = [{ ...first, ...overrides } as never, ...rest]
    return score
  }
  const pitch = { degree: 3, octave: 0, accidental: null }

  it("keeps divisi absent on a plain note", () => {
    const result = scoreSchema.safeParse(scoreWithNote({ type: "note", degree: 1 }))
    expect(result.success).toBe(true)
    if (result.success) expect("divisi" in result.data.parts[0].measures[0].notes[0]).toBe(false)
  })

  it("accepts one and two split pitches on a note", () => {
    expect(scoreSchema.safeParse(scoreWithNote({ type: "note", degree: 1, divisi: [pitch] })).success).toBe(true)
    expect(scoreSchema.safeParse(scoreWithNote({ type: "note", degree: 1, divisi: [pitch, { ...pitch, accidental: "flat" }] })).success).toBe(true)
  })

  it("rejects three entries, degree 0, an empty array and divisi on a rest", () => {
    expect(scoreSchema.safeParse(scoreWithNote({ type: "note", degree: 1, divisi: [pitch, pitch, pitch] })).success).toBe(false)
    expect(scoreSchema.safeParse(scoreWithNote({ type: "note", degree: 1, divisi: [{ ...pitch, degree: 0 }] })).success).toBe(false)
    expect(scoreSchema.safeParse(scoreWithNote({ type: "note", degree: 1, divisi: [] })).success).toBe(false)
    expect(scoreSchema.safeParse(scoreWithNote({ type: "rest", degree: null, divisi: [pitch] })).success).toBe(false)
  })
})
