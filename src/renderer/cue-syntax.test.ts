import { describe, it, expect } from "vitest"
import { parseCue, cueHasDotsBelow } from "./cue-syntax"
import type { CueSegment } from "./cue-syntax"

const text = (value: string): CueSegment => ({ kind: "text", text: value })
const numeral = (
  digit: string,
  marks: { below?: 0 | 1 | 2; above?: 0 | 1 | 2; stroke?: "sharp" | "flat" } = {},
): CueSegment => ({ kind: "numeral", digit, dotsBelow: marks.below ?? 0, dotsAbove: marks.above ?? 0, stroke: marks.stroke ?? null })

describe("parseCue", () => {
  it("draws a stroke inside a modulation", () => {
    expect(parseCue("[5/=1]")).toEqual([text("["), numeral("5", { stroke: "sharp" }), text("=1]")])
  })

  it("backslash is a flat", () => {
    expect(parseCue("5\\")).toEqual([numeral("5", { stroke: "flat" })])
  })

  it("dots after the digit sit above", () => {
    expect(parseCue("1..")).toEqual([numeral("1", { above: 2 })])
  })

  it("dots before the digit sit below", () => {
    expect(parseCue("[1=.5]")).toEqual([text("[1="), numeral("5", { below: 1 }), text("]")])
    expect(parseCue("..3")).toEqual([numeral("3", { below: 2 })])
  })

  it("marks combine, stroke and high dots in either order", () => {
    expect(parseCue(".5/")).toEqual([numeral("5", { below: 1, stroke: "sharp" })])
    expect(parseCue("5/.")).toEqual([numeral("5", { above: 1, stroke: "sharp" })])
    expect(parseCue("5./")).toEqual([numeral("5", { above: 1, stroke: "sharp" })])
  })

  it("low and high dots never share one numeral", () => {
    expect(parseCue(".5.")).toEqual([numeral("5", { below: 1 }), text(".")])
  })

  it("a third dot stays literal", () => {
    expect(parseCue("5...")).toEqual([numeral("5", { above: 2 }), text(".")])
    expect(parseCue("...5")).toEqual([text("."), numeral("5", { below: 2 })])
  })

  it("unmarked numerals, 0, 8 and other characters stay text", () => {
    expect(parseCue("0/")).toEqual([text("0/")])
    expect(parseCue("8.")).toEqual([text("8.")])
    expect(parseCue("[1#=1]")).toEqual([text("[1#=1]")])
    expect(parseCue("[5=3]")).toEqual([text("[5=3]")])
  })

  it("lone marks and the empty string", () => {
    expect(parseCue("/")).toEqual([text("/")])
    expect(parseCue(".")).toEqual([text(".")])
    expect(parseCue("")).toEqual([])
  })
})

describe("cueHasDotsBelow", () => {
  it("is true only for low dots", () => {
    expect(cueHasDotsBelow(parseCue(".5/"))).toBe(true)
    expect(cueHasDotsBelow(parseCue("5.."))).toBe(false)
    expect(cueHasDotsBelow(parseCue("[5=3]"))).toBe(false)
  })
})
