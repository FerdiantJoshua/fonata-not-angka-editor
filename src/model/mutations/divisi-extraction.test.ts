import { describe, it, expect } from "vitest"
import { makeId } from "../accessors/id"
import { noteTicks } from "../accessors/ticks"
import { makeRest, makeDot } from "../accessors/note-factory"
import { expectedMeasureLength } from "../accessors/access"
import { makeTestScore, makeTestPart } from "../test-helpers"
import { DEMO_SCORE } from "../demo-score"
import { planDivisiExtraction, type DivisiExtractionOptions } from "./divisi-extraction"
import { addPart, insertPartAt } from "./parts"
import {
  suggestDivisiTarget, detectDivisiSplitCandidates, extractedPartName,
} from "../accessors/divisi-split"
import type { Score, Note, Part, DivisiPitch } from "../types"

// ── Builders ─────────────────────────────────────────────────────────────────

type Degree = NonNullable<Note["degree"]>

function note(degree: Degree, overrides: Partial<Note> = {}): Note {
  return {
    id: makeId(), type: "note", degree, octave: 0, accidental: null, duration: "quarter",
    voice: 1, tuplet: null, tied: false, articulations: [], ...overrides,
  }
}
function split(degree: Degree, lower: Degree[], overrides: Partial<Note> = {}): Note {
  const divisi: DivisiPitch[] = lower.map((d) => ({ degree: d, octave: 0, accidental: null }))
  return note(degree, { divisi, ...overrides })
}
const rest = (duration: Note["duration"] = "quarter") => makeRest(duration)
const dot = (duration: Note["duration"] = "quarter") => makeDot(duration)

function part(id: string, name: string, bars: Note[][]): Part {
  return { ...makeTestPart(id, name, bars.length), measures: bars.map((notes) => ({ notes })) }
}
function score(...parts: Part[]): Score {
  return makeTestScore(parts)
}
const restBar = () => [rest(), rest(), rest(), rest()]

// "6[4]/q ./8 0/8" style text for one bar, for readable assertions.
function show(bar: Note[]): string {
  const short: Record<string, string> = { quarter: "q", eighth: "8", sixteenth: "16", thirtysecond: "32", half: "h", whole: "w" }
  return bar.map((n) => {
    const d = short[n.duration]
    if (n.type === "rest") return `0/${d}`
    if (n.type === "dot") return `./${d}`
    const lines = n.divisi ? `[${n.divisi.map((p) => p.degree).join(",")}]` : ""
    return `${n.degree}${lines}/${d}${n.tied ? "~" : ""}`
  }).join(" ")
}
const barOf = (s: Score, partId: string, measureIndex = 0) => show(s.parts.find((p) => p.id === partId)!.measures[measureIndex].notes)

function intoPart(sourcePartId: string, targetPartId: string, extra: Partial<DivisiExtractionOptions> = {}): DivisiExtractionOptions {
  return { sourcePartId, target: { kind: "part", partId: targetPartId }, copyUnisons: false, ...extra }
}

// Every bar of every part holds exactly its expected length.
function badBars(s: Score): string[] {
  const bad: string[] = []
  for (const p of s.parts) {
    p.measures.forEach((measure, measureIndex) => {
      const length = expectedMeasureLength(s, measureIndex)
      const expected = (4 * 120 * length.numerator) / length.denominator
      const actual = Math.round(measure.notes.reduce((sum, n) => sum + noteTicks(n), 0))
      if (actual !== expected) bad.push(`${p.name} bar ${measureIndex + 1}`)
    })
  }
  return bad
}

// ── Units and fit ────────────────────────────────────────────────────────────

describe("planDivisiExtraction — units", () => {
  it("moves line 2 of a 2-line note and line 3 of a 3-line note", () => {
    const s = score(
      part("s", "S", [[split(6, [4]), split(1, [6, 4]), rest(), rest()]]),
      part("a", "A", [restBar()]),
    )
    const result = planDivisiExtraction(s, intoPart("s", "a"))
    expect(barOf(result.score, "s")).toBe("6/q 1[6]/q 0/q 0/q")
    expect(barOf(result.score, "a")).toBe("4/q 4/q 0/q 0/q")
    expect(result.splitCount).toBe(2)
  })

  it("ignores one-line notes when unisons are off", () => {
    const s = score(part("s", "S", [[note(5), split(6, [4]), rest(), rest()]]), part("a", "A", [restBar()]))
    const result = planDivisiExtraction(s, intoPart("s", "a"))
    expect(barOf(result.score, "a")).toBe("0/q 4/q 0/q 0/q")
  })

  it("copies sustain dots and re-divides target rests (bar 75 shape)", () => {
    const s = score(
      part("s", "S", [[split(6, [4]), dot("eighth"), split(6, [4], { duration: "eighth" }), split(6, [4]), split(1, [6])]]),
      part("a", "A", [restBar()]),
    )
    const result = planDivisiExtraction(s, intoPart("s", "a"))
    expect(barOf(result.score, "a")).toBe("4/q ./8 4/8 4/q 6/q")
    expect(badBars(result.score)).toEqual([])
  })

  it("leaves rest after a short unit inside a longer rest", () => {
    const s = score(part("s", "S", [[split(6, [4]), dot("eighth"), rest("eighth"), rest(), rest()]]), part("a", "A", [restBar()]))
    const result = planDivisiExtraction(s, intoPart("s", "a"))
    expect(barOf(result.score, "a")).toBe("4/q ./8 0/8 0/q 0/q")
  })

  it("fits two eighths inside a quarter rest next to target notes (bar 90 shape)", () => {
    const s = score(
      part("s", "S", [[note(3), dot(), dot(), split(3, [7], { duration: "eighth" }), split(2, [7], { duration: "eighth" })]]),
      part("a", "A", [[note(6), dot(), note(5), rest()]]),
    )
    const result = planDivisiExtraction(s, intoPart("s", "a"))
    expect(barOf(result.score, "a")).toBe("6/q ./q 5/q 7/8 7/8")
    expect(result.skippedCount).toBe(0)
  })

  it("skips a unit when the target has a note there", () => {
    const s = score(part("t", "T", [[split(3, [5]), rest(), rest(), rest()]]), part("b", "B", [[note(5), rest(), rest(), rest()]]))
    const result = planDivisiExtraction(s, intoPart("t", "b"))
    expect(result.skippedCount).toBe(1)
    expect(result.skippedBars).toEqual([1])
    expect(result.score).toBe(s)
  })

  it("moves a unit across a barline only when both bars are free", () => {
    const bars = (targetSecond: Note[]) => score(
      part("s", "S", [[rest(), rest(), rest(), split(5, [3])], [dot(), dot(), rest(), rest()]]),
      part("a", "A", [restBar(), targetSecond]),
    )
    const free = planDivisiExtraction(bars(restBar()), intoPart("s", "a"))
    expect(barOf(free.score, "a", 0)).toBe("0/q 0/q 0/q 3/q")
    expect(barOf(free.score, "a", 1)).toBe("./q ./q 0/q 0/q")

    const blocked = planDivisiExtraction(bars([rest(), note(1), rest(), rest()]), intoPart("s", "a"))
    expect(blocked.skippedCount).toBe(1)
    expect(blocked.splitCount).toBe(0)
  })

  it("keeps a triplet whole", () => {
    const triplet = (position: "start" | "middle" | "end") => ({ position, ratio: { actual: 3, normal: 2 } })
    const s = score(
      part("s", "S", [[
        split(1, [5], { duration: "eighth", tuplet: triplet("start") }),
        note(2, { duration: "eighth", tuplet: triplet("middle") }),
        split(3, [1], { duration: "eighth", tuplet: triplet("end") }),
        rest(), rest(), rest(),
      ]]),
      part("a", "A", [restBar()]),
    )
    const result = planDivisiExtraction(s, intoPart("s", "a"))
    const alto = result.score.parts[1].measures[0].notes
    expect(alto.slice(0, 3).map((n) => n.tuplet?.position)).toEqual(["start", "middle", "end"])
    expect(alto.slice(0, 3).map((n) => n.type)).toEqual(["note", "rest", "note"])
    expect(badBars(result.score)).toEqual([])
  })

  it("skips when a span edge would cut a target tuplet", () => {
    const triplet = (position: "start" | "middle" | "end") => ({ position, ratio: { actual: 3, normal: 2 } })
    const s = score(
      part("s", "S", [[split(1, [5], { duration: "eighth" }), rest("eighth"), rest(), rest(), rest()]]),
      part("a", "A", [[
        rest("eighth"), { ...rest("eighth"), tuplet: triplet("start") }, { ...rest("eighth"), tuplet: triplet("middle") },
        { ...rest("eighth"), tuplet: triplet("end") }, rest(), rest(),
      ].map((n, i) => (i === 0 ? { ...n, tuplet: triplet("start") } : n))]),
    )
    // Target bar: a triplet of eighth rests at beat 1 (plus a broken group); an untupled eighth can't land inside it.
    const result = planDivisiExtraction(s, intoPart("s", "a"))
    expect(result.splitCount).toBe(0)
  })

  it("respects the bar range", () => {
    const s = score(
      part("s", "S", [[split(6, [4]), rest(), rest(), rest()], [split(6, [4]), rest(), rest(), rest()]]),
      part("a", "A", [restBar(), restBar()]),
    )
    const result = planDivisiExtraction(s, intoPart("s", "a", { measureRange: { start: 1, end: 1 } }))
    expect(barOf(result.score, "a", 0)).toBe("0/q 0/q 0/q 0/q")
    expect(barOf(result.score, "a", 1)).toBe("4/q 0/q 0/q 0/q")
  })
})

describe("planDivisiExtraction — copy rules", () => {
  it("copies articulations, not lyrics", () => {
    const host = split(6, [4], { articulations: ["accent"] })
    const s0 = score(part("s", "S", [[host, rest(), rest(), rest()]]), part("a", "A", [restBar()]))
    const s = { ...s0, parts: s0.parts.map((p) => (p.id === "s" ? { ...p, lyricLines: [{ verseNumber: 1, syllables: { [host.id]: { text: "praise", connector: "none" as const } } }] } : p)) }
    const result = planDivisiExtraction(s, intoPart("s", "a"))
    const alto = result.score.parts[1]
    expect(alto.measures[0].notes[0].articulations).toEqual(["accent"])
    expect(alto.lyricLines).toEqual([])
    expect(result.score.parts[0].lyricLines[0].syllables[host.id].text).toBe("praise")
  })

  it("ties the copy only when the tie target moves with the same pitch", () => {
    const tied = (next: Note) => score(
      part("s", "S", [[split(6, [4], { tied: true }), next, rest(), rest()]]),
      part("a", "A", [restBar()]),
    )
    expect(barOf(planDivisiExtraction(tied(split(6, [4])), intoPart("s", "a")).score, "a")).toBe("4/q~ 4/q 0/q 0/q")
    expect(barOf(planDivisiExtraction(tied(split(6, [3])), intoPart("s", "a")).score, "a")).toBe("4/q 3/q 0/q 0/q")
  })

  it("copies unisons inside a split phrase only (bar 32 shape)", () => {
    const s = score(
      part("s", "S", [
        [split(2, [5]), split(1, [5]), rest(), note(5, { duration: "eighth" }), split(1, [5], { duration: "eighth" })],
        [note(6), note(7), note(1), rest()],
      ]),
      part("a", "A", [restBar(), restBar()]),
    )
    const result = planDivisiExtraction(s, intoPart("s", "a", { copyUnisons: true }))
    expect(barOf(result.score, "a", 0)).toBe("5/q 5/q 0/q 5/8 5/8")
    // The next phrase runs on from bar 1 beat 4, so it contains a split and its notes are unisons too.
    expect(barOf(result.score, "a", 1)).toBe("6/q 7/q 1/q 0/q")
    expect(result.unisonCount).toBe(4)
    expect(barOf(result.score, "s", 0)).toBe("2/q 1/q 0/q 5/8 1/8")
  })

  it("leaves a solo phrase alone", () => {
    const s = score(part("b", "B", [[note(6), note(7), note(1), rest()]]), part("x", "X", [restBar()]))
    const result = planDivisiExtraction(s, intoPart("b", "x", { copyUnisons: true }))
    expect(result.unisonCount).toBe(0)
    expect(result.score).toBe(s)
  })

  it("turns a target rest-dot after the copy into a rest", () => {
    const s = score(part("s", "S", [[split(6, [4]), rest(), rest(), rest()]]), part("a", "A", [[rest(), dot(), rest(), rest()]]))
    const result = planDivisiExtraction(s, intoPart("s", "a"))
    expect(barOf(result.score, "a")).toBe("4/q 0/q 0/q 0/q")
  })
})

// ── New part ─────────────────────────────────────────────────────────────────

describe("insertPartAt / addPart", () => {
  it("addPart still appends a default part", () => {
    const s = score(makeTestPart("s", "S"))
    const { score: next } = addPart(s)
    expect(next.parts.map((p) => p.name)).toEqual(["S", "A"])
  })

  it("inserts at the index with template settings", () => {
    const s = score(makeTestPart("s", "S"), makeTestPart("b", "B"))
    const { score: next } = insertPartAt(s, 1, { name: "X", color: "red", hideWhenEmpty: true })
    expect(next.parts.map((p) => p.name)).toEqual(["S", "X", "B"])
    expect(next.parts[1].color).toBe("red")
    expect(next.parts[1].hideWhenEmpty).toBe(true)
    expect(badBars(next)).toEqual([])
  })

  it("names the new part after the source, never parsing it", () => {
    const s = score(makeTestPart("v1", "Soprano voice 1"), makeTestPart("s", "S"), makeTestPart("x", "S (lower)"))
    expect(extractedPartName(s, "v1")).toBe("Soprano voice 1 (lower)")
    expect(extractedPartName(s, "s")).toBe("S (lower 2)")
  })
})

describe("planDivisiExtraction — new part", () => {
  it("creates the part right after the source and moves everything", () => {
    const s = score(
      part("s", "S", [restBar()]), part("a", "A", [restBar()]),
      part("t", "T", [[split(3, [1]), dot(), split(2, [7]), rest()]]), part("b", "B", [[note(1), note(1), note(1), note(1)]]),
    )
    const result = planDivisiExtraction(s, { sourcePartId: "t", target: { kind: "new" }, copyUnisons: true })
    expect(result.score.parts.map((p) => p.name)).toEqual(["S", "A", "T", "T (lower)", "B"])
    expect(result.skippedCount).toBe(0)
    expect(result.targetName).toBe("T (lower)")
    expect(barOf(result.score, result.targetPartId!)).toBe("1/q ./q 7/q 0/q")
    expect(badBars(result.score)).toEqual([])
  })

  it("creates no part when nothing moves", () => {
    const s = score(part("t", "T", [[note(3), rest(), rest(), rest()]]))
    const result = planDivisiExtraction(s, { sourcePartId: "t", target: { kind: "new" }, copyUnisons: true })
    expect(result.score).toBe(s)
  })
})

// ── Target suggestion and hint detection ─────────────────────────────────────

describe("suggestDivisiTarget / detectDivisiSplitCandidates", () => {
  const many = (count: number) => Array.from({ length: count }, () => [split(6, [4]), split(6, [4]), split(6, [4]), split(6, [4])])
  it("suggests the part below when it is free, else a new part", () => {
    const free = score(part("s", "S", many(3)), part("a", "A", many(3).map(() => restBar())))
    expect(suggestDivisiTarget(free, "s")).toEqual({ kind: "part", partId: "a" })
    const busy = score(part("s", "S", many(3)), part("a", "A", many(3).map(() => [note(1), note(1), note(1), note(1)])))
    expect(suggestDivisiTarget(busy, "s")).toEqual({ kind: "new" })
    expect(suggestDivisiTarget(free, "a")).toEqual({ kind: "new" })
  })

  it("flags split-heavy parts only", () => {
    const few = score(part("s", "S", [[split(6, [4]), split(6, [4]), split(6, [4]), note(1)], [note(1), note(1), note(1), note(1)]]))
    expect(detectDivisiSplitCandidates(few)).toEqual([])
    const heavy = score(part("m", "Men", many(3)))
    expect(detectDivisiSplitCandidates(heavy)).toEqual([{ sourcePartId: "m", target: { kind: "new" } }])
  })
})

// ── Demo score ───────────────────────────────────────────────────────────────
// DEMO_SCORE bars 29–32 (index 28–31) hold Tenor + Bass on one staff: see the Tenor comment there.
// The demo has a pickup, so bar index 31 displays as bar 31.

describe("demo score: Tenor + Bass on one staff", () => {
  const TENOR = "part-tenor"
  const BASS = "part-bass"
  const passage = (s: Score, partId: string) => [28, 29, 30, 31].map((index) => barOf(s, partId, index))

  it("is the only hint candidate, with Bass as its target", () => {
    expect(detectDivisiSplitCandidates(DEMO_SCORE)).toEqual([{ sourcePartId: TENOR, target: { kind: "part", partId: BASS } }])
  })

  it("moves the lower line to Bass, copies the unison, leaves the solo, skips the busy beat", () => {
    const result = planDivisiExtraction(DEMO_SCORE, intoPart(TENOR, BASS, { copyUnisons: true }))
    expect(passage(result.score, BASS)).toEqual([
      "1/q ./8 1/8 2/q 1/q",   // dot sustains the copy; Bass rests re-divided
      "3/q 4/q 1/q 7/q",       // 4 is the unison
      "./q 0/q 0/q 0/q",       // held over the barline; then the solo phrase is not copied
      "0/q 0/q 1/q 5/q",       // beat 4 was already Bass's own note
    ])
    expect(passage(result.score, TENOR)).toEqual([
      "3/q ./8 3/8 4/q 5[3]/q",   // the 3-line note keeps lines 1–2
      "5/q 4/q 3/q 2/q",
      "./q 0/q 1/q 7/q",
      "1/q 0/q 3/q 2[7]/q",       // the skipped split stays stacked
    ])
    expect(result.splitCount).toBe(8)
    expect(result.unisonCount).toBe(1)
    expect(result.skippedCount).toBe(1)
    expect(result.skippedBars).toEqual([31])
    expect(badBars(result.score)).toEqual(badBars(DEMO_SCORE))   // the demo's deliberately wrong bars only
  })

  it("leaves the unison when the box is off", () => {
    const result = planDivisiExtraction(DEMO_SCORE, intoPart(TENOR, BASS, { copyUnisons: false }))
    expect(barOf(result.score, BASS, 29)).toBe("3/q 0/q 1/q 7/q")
    expect(result.unisonCount).toBe(0)
  })

  it("extracts into a new part under Tenor with nothing skipped", () => {
    const result = planDivisiExtraction(DEMO_SCORE, { sourcePartId: TENOR, target: { kind: "new" }, copyUnisons: true })
    expect(result.score.parts.map((p) => p.name)).toEqual(["Soprano", "Alto", "Tenor", "Tenor (lower)", "Bass"])
    expect(result.skippedCount).toBe(0)
    expect(barOf(result.score, result.targetPartId!, 31)).toBe("0/q 0/q 1/q 7/q")
  })

  it("only touches bars 29–32", () => {
    const result = planDivisiExtraction(DEMO_SCORE, intoPart(TENOR, BASS, { copyUnisons: true }))
    for (const partId of [TENOR, BASS]) {
      const before = DEMO_SCORE.parts.find((p) => p.id === partId)!.measures
      const after = result.score.parts.find((p) => p.id === partId)!.measures
      expect([...after.slice(0, 28), ...after.slice(32)]).toEqual([...before.slice(0, 28), ...before.slice(32)])
    }
  })
})
