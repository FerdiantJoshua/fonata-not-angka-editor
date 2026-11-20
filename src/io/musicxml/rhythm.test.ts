import { describe, it, expect } from "vitest"
import { DEMO_SCORE } from "@/src/model"
import { buildTieTargets, CHORD_TICKS_PER_QUARTER } from "@/src/model/accessors"
import { readFileSync, readdirSync } from "node:fs"
import { resolve } from "node:path"
import { parseNotangka } from "@/src/io/notangka-file"
import {
  applyTieTargets, assignBeams, assignPartBeams, buildPartEvents, describeRunTotal, partDivisions,
  type ExportNote,
} from "./rhythm"
import { makeScore, note, rest, sustain, tupletNotes } from "./test-helpers"

function eventsOf(measures: Parameters<typeof makeScore>[0]["parts"][number]) {
  const score = makeScore({ parts: [measures] })
  const divisions = partDivisions(score.parts[0])
  const partEvents = buildPartEvents(score, score.parts[0], divisions)
  applyTieTargets(partEvents, buildTieTargets(score))
  assignPartBeams(score, partEvents)
  return { score, partEvents }
}

describe("partDivisions", () => {
  it("is 120 for a plain part", () => {
    expect(partDivisions(makeScore({ parts: [[[note(1)]]] }).parts[0])).toBe(120)
  })

  it("is 840 with a septuplet", () => {
    const score = makeScore({ parts: [[tupletNotes(7, 4, "sixteenth").map((tupletNote) => tupletNote)]] })
    expect(partDivisions(score.parts[0])).toBe(840)
  })

  it("is raised by a chord position that falls inside a triplet", () => {
    const score = makeScore({ parts: [[[note(1)]]] })
    // 1/3 of a quarter in chord units needs divisions divisible by 3 beyond 120? 120 already has it; use 1/7.
    expect(partDivisions(score.parts[0], [CHORD_TICKS_PER_QUARTER / 7])).toBe(840)
  })

  it("stays at or below the chord unit for the demo score", () => {
    const divisions = partDivisions(DEMO_SCORE.parts[0], DEMO_SCORE.chords.map((chord) => chord.tickOffset))
    expect(divisions).toBeLessThanOrEqual(CHORD_TICKS_PER_QUARTER)
  })
})

describe("describeRunTotal", () => {
  it("matches the §4.4.1 table", () => {
    expect(describeRunTotal(120)).toEqual({ type: "quarter", dots: 0 })
    expect(describeRunTotal(180)).toEqual({ type: "quarter", dots: 1 })
    expect(describeRunTotal(240)).toEqual({ type: "half", dots: 0 })
    expect(describeRunTotal(360)).toEqual({ type: "half", dots: 1 })
    expect(describeRunTotal(480)).toEqual({ type: "whole", dots: 0 })
    expect(describeRunTotal(720)).toEqual({ type: "whole", dots: 1 })
    expect(describeRunTotal(15)).toEqual({ type: "32nd", dots: 0 })
    expect(describeRunTotal(210)).toBeNull()   // 1.75 quarters: would need two dots
    expect(describeRunTotal(150)).toBeNull()   // 1.25 quarters
  })
})

describe("run collapse", () => {
  const typesOf = (events: ExportNote[]) => events.map((event) => `${event.type}${event.dots ? "." : ""}`)

  it("quarter + 3 dots → one whole note", () => {
    const { partEvents } = eventsOf([[note(1), sustain(), sustain(), sustain()]])
    expect(typesOf(partEvents.measures[0])).toEqual(["whole"])
  })

  it("quarter + dot quarter → half", () => {
    expect(typesOf(eventsOf([[note(1), sustain(), note(2), rest()]]).partEvents.measures[0])).toEqual(["half", "quarter", "quarter"])
  })

  it("quarter + dot quarter ×2 → dotted half", () => {
    expect(typesOf(eventsOf([[note(1), sustain(), sustain(), note(2)]]).partEvents.measures[0])).toEqual(["half.", "quarter"])
  })

  it("quarter + dot eighth → dotted quarter (one dot)", () => {
    const { partEvents } = eventsOf([[note(1), sustain("eighth"), note(2, "eighth"), note(3), note(4)]])
    expect(typesOf(partEvents.measures[0]).slice(0, 2)).toEqual(["quarter.", "eighth"])
  })

  it("quarter + dot eighth + dot 16th → tied chain, no dots", () => {
    const { partEvents } = eventsOf([[note(1), sustain("eighth"), sustain("sixteenth"), note(2, "sixteenth")]])
    const events = partEvents.measures[0]
    expect(typesOf(events).slice(0, 3)).toEqual(["quarter", "eighth", "16th"])
    expect(events.slice(0, 3).map((event) => [event.tieStop, event.tieStart])).toEqual([[false, true], [true, true], [true, false]])
  })

  it("quarter + dot 16th → tied chain", () => {
    const { partEvents } = eventsOf([[note(1), sustain("sixteenth"), note(2, "sixteenth")]])
    expect(typesOf(partEvents.measures[0]).slice(0, 2)).toEqual(["quarter", "16th"])
    expect(partEvents.measures[0][0].tieStart).toBe(true)
    expect(partEvents.measures[0][1].tieStop).toBe(true)
  })
})

describe("sustain across the barline", () => {
  it("a leading dot becomes a tied note of the same head", () => {
    const head = note(5)
    const { partEvents } = eventsOf([[note(1), note(2), note(3), head], [sustain(), note(1), note(2), note(3)]])
    const lastOfBarOne = partEvents.measures[0][3]
    const firstOfBarTwo = partEvents.measures[1][0]
    expect(lastOfBarOne.tieStart).toBe(true)
    expect(firstOfBarTwo.tieStop).toBe(true)
    expect(firstOfBarTwo.type).toBe("quarter")
    expect(firstOfBarTwo.head).toBe(lastOfBarOne.head)
    expect(firstOfBarTwo.startsHead).toBe(false)
  })
})

describe("rests", () => {
  it("a bar of three quarter rests in 3/4 is one measure rest", () => {
    const { partEvents } = eventsOf([[rest(), rest(), rest()]])
    expect(partEvents.measures[0]).toHaveLength(1)
    expect(partEvents.measures[0][0]).toMatchObject({ kind: "rest", measureRest: true, duration: 360 })
  })

  it("mixed bars write rests one by one", () => {
    const { partEvents } = eventsOf([[note(1), rest(), rest(), rest()]])
    expect(partEvents.measures[0].map((event) => event.kind)).toEqual(["note", "rest", "rest", "rest"])
  })
})

describe("tuplets", () => {
  it("a half-note triplet keeps half notes and start/stop", () => {
    const { partEvents } = eventsOf([[...tupletNotes(3, 2, "half")]])
    const events = partEvents.measures[0]
    expect(events.map((event) => event.type)).toEqual(["half", "half", "half"])
    expect(events.map((event) => event.tuplet?.position)).toEqual(["start", "middle", "end"])
    expect(events.map((event) => event.duration)).toEqual([160, 160, 160])
  })
})

describe("ties", () => {
  it("a tie skips the tied note's own dots", () => {
    const first = note(5, "quarter", { tied: true })
    const second = note(5)
    const { partEvents } = eventsOf([[first, sustain(), sustain(), second]])
    const [run, target] = partEvents.measures[0]
    expect(run).toMatchObject({ type: "half", dots: 1, tieStart: true })
    expect(target.tieStop).toBe(true)
  })

  it("a tie followed by a rest writes nothing", () => {
    const { partEvents } = eventsOf([[note(5, "quarter", { tied: true }), rest(), note(1), note(2)]])
    const events = partEvents.measures[0]
    expect(events.every((event) => !event.tieStart && !event.tieStop)).toBe(true)
  })

  it("every buildTieTargets entry makes exactly one start/stop pair (demo score)", () => {
    const targets = buildTieTargets(DEMO_SCORE)
    let starts = 0
    let stops = 0
    for (const part of DEMO_SCORE.parts) {
      const divisions = partDivisions(part)
      const partEvents = buildPartEvents(DEMO_SCORE, part, divisions)
      const before = partEvents.measures.flat().length
      expect(before).toBeGreaterThan(0)
      applyTieTargets(partEvents, targets)
      for (const [tiedId, targetId] of targets) {
        if (partEvents.lastEventOfHead.has(tiedId)) {
          expect(partEvents.lastEventOfHead.get(tiedId)!.tieStart).toBe(true)
          expect(partEvents.firstEventOfHead.get(targetId)!.tieStop).toBe(true)
          starts++
          stops++
        }
      }
    }
    expect(starts).toBe(targets.size)
    expect(stops).toBe(targets.size)
  })
})

describe("beams", () => {
  const beamsOf = (events: ExportNote[]) => events.map((event) => event.beams.map((beam) => `${beam.number}:${beam.value}`))

  it("two eighths on one beat", () => {
    const { partEvents } = eventsOf([[note(1, "eighth"), note(2, "eighth"), note(3), note(4), note(5)]])
    expect(beamsOf(partEvents.measures[0]).slice(0, 2)).toEqual([["1:begin"], ["1:end"]])
  })

  it("no beam across the beat", () => {
    const { partEvents } = eventsOf([[rest("eighth"), note(1, "eighth"), note(2, "eighth"), rest("eighth"), note(3), note(4)]])
    const beams = beamsOf(partEvents.measures[0])
    expect(beams[1]).toEqual([])
    expect(beams[2]).toEqual([])
  })

  it("a 6/8 bar of six eighths beams in two groups of three", () => {
    const events: ExportNote[] = Array.from({ length: 6 }, (_, index) => ({
      kind: "note", measureRest: false, head: null, source: null, startsHead: true, type: "eighth", dots: 0,
      duration: 60, onset: index * 60, tuplet: null, tieStart: false, tieStop: false, beams: [],
    }))
    assignBeams(events, 180, 0)
    expect(beamsOf(events).map((beams) => beams[0])).toEqual(["1:begin", "1:continue", "1:end", "1:begin", "1:continue", "1:end"])
  })

  it("sixteenth-eighth-sixteenth gets hooks", () => {
    const { partEvents } = eventsOf([[note(1, "sixteenth"), note(2, "eighth"), note(3, "sixteenth"), note(4), note(5), note(6)]])
    expect(beamsOf(partEvents.measures[0]).slice(0, 3)).toEqual([
      ["1:begin", "2:forward hook"],
      ["1:continue"],
      ["1:end", "2:backward hook"],
    ])
  })

  it("a triplet of eighths is one group", () => {
    const { partEvents } = eventsOf([[...tupletNotes(3, 2, "eighth"), note(2, "eighth"), note(3, "eighth"), note(4), note(5)]])
    expect(beamsOf(partEvents.measures[0]).slice(0, 3)).toEqual([["1:begin"], ["1:continue"], ["1:end"]])
  })
})

describe("every sample score", () => {
  const sampleDirectory = resolve(__dirname, "../../../sample")
  const files = readdirSync(sampleDirectory).filter((name) => /\.(fonata|notangka)$/.test(name))

  it.each(files)("%s keeps divisions at or below the chord unit", (name) => {
    const result = parseNotangka(readFileSync(resolve(sampleDirectory, name), "utf8"))
    if (result.kind === "hard-failure") return
    const score = result.score
    const chordPositions = score.chords.map((chord) => chord.tickOffset)
    for (const part of score.parts) {
      expect(partDivisions(part, chordPositions)).toBeLessThanOrEqual(CHORD_TICKS_PER_QUARTER)
    }
  })
})
