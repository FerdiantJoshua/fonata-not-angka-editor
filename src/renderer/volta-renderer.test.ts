import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { computeLayout } from "./layout"
import { renderVoltas } from "./volta-renderer"
import { parseDataHit } from "./hit-testing"
import { makeTestPart as makePart, makeTestScore as makeScore } from "@/src/model/test-helpers"

function flatten(score: ReturnType<typeof makeScore>) {
  const plan = computeLayout(score, 794)
  return renderVoltas(plan, score).flat()
}

function hitValues(elements: ReactElement[]): string[] {
  return elements
    .map((el) => (el.props as Record<string, unknown>)["data-hit"] as string | undefined)
    .filter((v): v is string => v !== undefined)
}

describe("renderVoltas", () => {
  it("draws nothing for a score with no voltas", () => {
    const score = makeScore([makePart("s", "S", 4)])
    expect(flatten(score)).toEqual([])
  })

  it("a single-row volta renders one bracket segment carrying the text", () => {
    const score = makeScore([makePart("s", "S", 4)], {
      voltas: [{ id: "v1", startIndex: 0, endIndex: 1, text: "1." }],
    })
    const elements = flatten(score)
    const hits = new Set(hitValues(elements))
    expect(hits).toEqual(new Set(["volta:v1"]))
    const texts = elements.filter((el) => el.type === "text")
    expect(texts).toHaveLength(1)
    expect((texts[0].props as { children?: unknown }).children).toBe("1.")
  })

  it("a two-row split renders two segments, text on the first only, both sharing the same hit value", () => {
    const score = makeScore([makePart("s", "S", 8)], {
      lineBreaks: [4],
      voltas: [{ id: "v1", startIndex: 2, endIndex: 5, text: "1." }],
    })
    const elements = flatten(score)
    const paths = elements.filter((el) => el.type === "path")
    // Each segment draws a hit-corridor path + a visible path.
    expect(paths).toHaveLength(4)
    for (const p of paths) {
      const hit = (p.props as Record<string, unknown>)["data-hit"] as string
      expect(parseDataHit(hit)).toEqual({ kind: "volta", voltaId: "v1" })
    }
    const texts = elements.filter((el) => el.type === "text")
    expect(texts).toHaveLength(1)
  })

  it("two adjacent voltas each render their own bracket with independent text", () => {
    const score = makeScore([makePart("s", "S", 4)], {
      voltas: [
        { id: "v1", startIndex: 0, endIndex: 1, text: "1." },
        { id: "v2", startIndex: 2, endIndex: 3, text: "2." },
      ],
    })
    const elements = flatten(score)
    const hits = new Set(hitValues(elements))
    expect(hits).toEqual(new Set(["volta:v1", "volta:v2"]))
    const texts = elements.filter((el) => el.type === "text").map((el) => (el.props as { children?: unknown }).children)
    expect(texts.sort()).toEqual(["1.", "2."])
  })

  it("a split volta hooks only at its true start and end; the row-break edges stay open", () => {
    const score = makeScore([makePart("s", "S", 8)], {
      lineBreaks: [4],
      voltas: [{ id: "v1", startIndex: 2, endIndex: 5, text: "1." }],
    })
    const visible = flatten(score).filter((el) => el.type === "path" && !String(el.key).endsWith("-hit"))
    const [first, second] = visible.map((el) => (el.props as { d: string }).d)
    // M = start point, then L segments. First piece: hook down-left, line, no right hook.
    expect(first.match(/L/g)).toHaveLength(2)
    expect(second.match(/L/g)).toHaveLength(2)
    // First piece starts at the hook bottom (below the line); second starts on the line itself.
    const startY = (d: string) => Number(d.split(" ")[2])
    const lineY = (d: string) => Number(d.split(" ").slice(-1)[0])
    expect(startY(first)).toBeGreaterThan(Number(first.split(" ")[5]))
    expect(startY(second)).toBe(Number(second.split(" ")[5]))
    expect(lineY(second)).toBeGreaterThan(startY(second))
  })

  it("hooks stop just above the barline top, and the text sits inside the volta band", () => {
    const score = makeScore([makePart("s", "S", 4)], {
      voltas: [{ id: "v1", startIndex: 0, endIndex: 1, text: "1." }],
    })
    const plan = computeLayout(score, 794)
    const row = plan.pages[0].rows[0]
    const elements = renderVoltas(plan, score).flat()
    const d = (elements.find((el) => el.type === "path" && !String(el.key).endsWith("-hit"))!.props as { d: string }).d
    const numbers = d.split(" ").filter((token) => token !== "M" && token !== "L").map(Number)
    const hookBottom = numbers[1]
    expect(hookBottom).toBeLessThan(row.barlineTop)
    expect(row.barlineTop - hookBottom).toBeLessThanOrEqual(6)
    const text = elements.find((el) => el.type === "text")!.props as { y: number; fontSize: number }
    expect(text.y - text.fontSize * 0.75).toBeGreaterThanOrEqual(row.voltaBandTop!)
  })
})

