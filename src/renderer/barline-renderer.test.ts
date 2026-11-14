import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { computeLayout } from "./layout"
import { renderBarlines } from "./barline-renderer"
import { collapseMeasures } from "@/src/model/mutations"
import { makeTestPart as makePart, makeTestScore as makeScore } from "@/src/model/test-helpers"
import type { MeasureProperty } from "@/src/model/types"

function elementsFor(score: ReturnType<typeof makeScore>): ReactElement[] {
  const plan = computeLayout(score, 794)
  return renderBarlines(plan, score).flat()
}

function withRepeatMark(score: ReturnType<typeof makeScore>, index: number, patch: Partial<MeasureProperty>) {
  return {
    ...score,
    measureProperties: score.measureProperties.map((mp, i) => (i === index ? { ...mp, ...patch } : mp)),
  }
}

function dataHits(elements: ReactElement[]): string[] {
  return elements
    .map((el) => (el.props as Record<string, unknown>)["data-hit"] as string | undefined)
    .filter((v): v is string => v !== undefined)
}

function circleCount(elements: ReactElement[]): number {
  return elements.filter((el) => el.type === "circle").length
}

describe("renderBarlines — boundary hit corridors", () => {
  it("a boundary click still resolves to the measure on its left, including at a combined repeat", () => {
    let score = makeScore([makePart("s", "S", 4)])
    score = withRepeatMark(score, 1, { repeatEnd: true })
    score = withRepeatMark(score, 2, { repeatStart: true })

    const hits = dataHits(elementsFor(score))
    // Boundaries after m0, m1 (combined), m2, m3 — never one at rowStart (before m0).
    expect(hits).toEqual(["barline:0", "barline:1", "barline:2", "barline:3"])
  })

  it("emits no hit corridor for the row-opening boundary", () => {
    const score = makeScore([makePart("s", "S", 2)])
    const hits = dataHits(elementsFor(score))
    expect(hits).toEqual(["barline:0", "barline:1"])
  })
})

describe("renderBarlines — row-initial repeatStart", () => {
  it("replaces the plain row-opening line with the open-repeat mark", () => {
    let score = makeScore([makePart("s", "S", 2)])
    score = withRepeatMark(score, 0, { repeatStart: true })
    const elements = elementsFor(score)
    // The open mark draws a thick line plus two dots; a plain opening line draws neither.
    expect(circleCount(elements)).toBeGreaterThan(0)
  })

  it("draws no dots when no measure has a repeat mark", () => {
    const score = makeScore([makePart("s", "S", 2)])
    expect(circleCount(elementsFor(score))).toBe(0)
  })
})

describe("renderBarlines — collapsed block adjacent to a repeat", () => {
  it("resolves the boundary against the block's last underlying measure", () => {
    let score = makeScore([makePart("s", "S", 6)])
    score = collapseMeasures(score, 0, 3).score
    score = withRepeatMark(score, 3, { repeatStart: true })

    const elements = elementsFor(score)
    const hits = dataHits(elements)
    // The block (m0-m2) collapses to one layout entry; its boundary with m3 is still
    // keyed to measure 2 (the block's last real measure), not the block's head index.
    expect(hits).toContain("barline:2")
    expect(circleCount(elements)).toBeGreaterThan(0) // the repeatStart dots still render
  })
})

describe("renderBarlines — repetition count label", () => {
  function textContent(el: ReactElement): string {
    const children = (el.props as { children?: unknown }).children
    return Array.isArray(children) ? children.join("") : String(children ?? "")
  }

  function hasCountLabel(elements: ReactElement[], count: number): boolean {
    return elements.some((el) => el.type === "text" && textContent(el) === `${count}x`)
  }

  it("renders the count for a repeat with no volta present", () => {
    let score = makeScore([makePart("s", "S", 2)])
    score = withRepeatMark(score, 0, { repeatEnd: true, repetitionCount: 4 })
    expect(score.voltas).toEqual([])
    expect(hasCountLabel(elementsFor(score), 4)).toBe(true)
  })

  it("does not render when repetitionCount is null", () => {
    let score = makeScore([makePart("s", "S", 2)])
    score = withRepeatMark(score, 0, { repeatEnd: true, repetitionCount: null })
    expect(elementsFor(score).some((el) => el.type === "text" && /x$/.test(textContent(el)))).toBe(false)
  })

  it("does not render when repeatEnd is false, even with a count set", () => {
    let score = makeScore([makePart("s", "S", 2)])
    score = withRepeatMark(score, 0, { repeatEnd: false, repetitionCount: 3 })
    expect(hasCountLabel(elementsFor(score), 3)).toBe(false)
  })
})

describe("renderBarlines — bar number box with a pickup", () => {
  function boxNumbers(score: ReturnType<typeof makeScore>): unknown[] {
    return elementsFor(score)
      .filter((el) => el.type === "text" && String(el.key).startsWith("barnum-r") && String(el.key).endsWith("-num"))
      .map((el) => (el.props as { children: unknown }).children)
  }

  it("numbers from 0 with a pickup and from 1 without", () => {
    const part = makePart("s", "S", 8)
    const score = { ...makeScore([part]), measuresPerRow: 4 }
    expect(boxNumbers(score)).toEqual([1, 5])

    const pickup = withRepeatMark(score, 0, { partialLength: { numerator: 2, denominator: 4 } })
    expect(boxNumbers(pickup)).toEqual([0, 5])
  })
})
