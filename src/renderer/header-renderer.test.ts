import { describe, it, expect } from "vitest"
import type { ReactElement } from "react"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"
import { computeLayout, flattenRows } from "./layout"
import { renderHeader } from "./header-renderer"

// Flatten a React element's text children (including <tspan>s) into one string.
function textOf(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(" ").trim()
  if (node && typeof node === "object" && "props" in node) return textOf((node as ReactElement<{ children?: unknown }>).props.children)
  return ""
}

function headerFor(overrides: Parameters<typeof makeTestScore>[1]) {
  const score = makeTestScore([makeTestPart("s", "S", 4)], overrides)
  const plan = computeLayout(score, 794)
  const elements = renderHeader(score, plan)
  const byKey = (key: string) => elements.find((element) => element.key === key) as ReactElement<{ y: number }> | undefined
  return { plan, elements, keyMeter: byKey("hdr-key-meter"), tempo: byKey("hdr-tempo") }
}

describe("two-line key block (Pass 6)", () => {
  it("line 1 is key + meter, line 2 is tempo with its label", () => {
    const { keyMeter, tempo } = headerFor({ tempo: { bpm: 120, label: "Moderato" } })
    expect(textOf(keyMeter)).toMatch(/^Do = C\s+4\/4$/)
    expect(textOf(tempo)).toMatch(/^♩ = 120\s+Moderato$/)
  })

  it("line 2 is just the bpm when the label is null", () => {
    const { tempo } = headerFor({ tempo: { bpm: 90, label: null } })
    expect(textOf(tempo)).toBe("♩ = 90")
  })

  it("no '|' separators anywhere in the key block", () => {
    const { keyMeter, tempo } = headerFor({ tempo: { bpm: 120, label: "Moderato" } })
    expect(textOf(keyMeter)).not.toContain("|")
    expect(textOf(tempo)).not.toContain("|")
  })

  it("tempo sits below line 1, and the first row starts below the tempo baseline", () => {
    const { plan, keyMeter, tempo } = headerFor({ tempo: { bpm: 120, label: "Moderato" } })
    expect(tempo!.props.y).toBeGreaterThan(keyMeter!.props.y)
    expect(flattenRows(plan)[0].y).toBeGreaterThan(tempo!.props.y)
  })
})
