import { describe, it, expect, vi, afterEach } from "vitest"
import type { ReactElement } from "react"
import { makeTestPart, makeTestScore } from "@/src/model/test-helpers"
import { nameToKeySignature } from "@/src/model"
import { computeLayout, flattenRows } from "./layout"
import { renderHeader, renderKeyChangeLabels } from "./header-renderer"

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

describe("score tonic mode in the header (Pass 6)", () => {
  const G_MAJOR = nameToKeySignature("G")

  it("Do = G and La = E share one key signature", () => {
    expect(textOf(headerFor({ keySignature: G_MAJOR, tonicMode: "do" }).keyMeter)).toMatch(/^Do = G\s+4\/4$/)
    expect(textOf(headerFor({ keySignature: G_MAJOR, tonicMode: "la" }).keyMeter)).toMatch(/^La = E\s+4\/4$/)
  })

  it("a later key change keeps its own mode when the score's mode changes", () => {
    const score = makeTestScore([makeTestPart("s", "S", 2)], { tonicMode: "la" })
    score.measureProperties[1] = { ...score.measureProperties[1], keyChange: { key: "D", tonicMode: "do" } }
    const elements = renderKeyChangeLabels(computeLayout(score, 794), score).flat() as ReactElement[]
    expect(textOf(elements.find((element) => element.key === "key-chg-m1"))).toBe("(Do = D)")
  })
})

describe("key / meter change label style (Pass 6)", () => {
  type LabelProps = { x: number; fontStyle: string; fontWeight: string }

  function labelsFor(keyChange: Record<string, unknown> | null, timeSignatureChange: Record<string, unknown> | null) {
    const score = makeTestScore([makeTestPart("s", "S", 2)])
    score.measureProperties[1] = {
      ...score.measureProperties[1],
      keyChange: keyChange as never,
      timeSignatureChange: timeSignatureChange as never,
    }
    const plan = computeLayout(score, 794)
    const elements = renderKeyChangeLabels(plan, score).flat() as ReactElement<LabelProps>[]
    return {
      key: elements.find((element) => element.key === "key-chg-m1")?.props,
      meter: elements.find((element) => element.key === "meter-chg-m1")?.props,
    }
  }

  afterEach(() => vi.unstubAllGlobals())

  it("unstyled changes keep today's look: key italic, meter italic + bold", () => {
    const { key, meter } = labelsFor({ key: "E", tonicMode: "do" }, { numerator: 3, denominator: 4 })
    expect(key).toMatchObject({ fontStyle: "italic", fontWeight: "normal" })
    expect(meter).toMatchObject({ fontStyle: "italic", fontWeight: "bold" })
  })

  it("stored style wins over the default", () => {
    const { key, meter } = labelsFor(
      { key: "E", tonicMode: "do", italic: false, bold: true },
      { numerator: 3, denominator: 4, italic: false, bold: false },
    )
    expect(key).toMatchObject({ fontStyle: "normal", fontWeight: "bold" })
    expect(meter).toMatchObject({ fontStyle: "normal", fontWeight: "normal" })
  })

  it("a bold key label pushes the meter label further right than a non-bold one", () => {
    // Fake canvas: bold text measures wider.
    vi.stubGlobal("document", {
      createElement: () => ({
        getContext: () => {
          const context = { font: "", measureText: (text: string) => ({ width: text.length * (context.font.includes("bold") ? 10 : 6) }) }
          return context
        },
      }),
    })
    const plain = labelsFor({ key: "E", tonicMode: "do", bold: false }, { numerator: 3, denominator: 4 })
    const bold = labelsFor({ key: "E", tonicMode: "do", bold: true }, { numerator: 3, denominator: 4 })
    expect(bold.meter!.x).toBeGreaterThan(plain.meter!.x)
  })
})

describe("multi-line credits (Pass 6)", () => {
  type CreditProps = { x: number; y: number; textAnchor: string; fontSize: number }
  function creditsFor(overrides: Parameters<typeof makeTestScore>[1]) {
    const { plan, elements, keyMeter } = headerFor(overrides)
    const credit = (key: string) => elements.find((element) => element.key === key) as ReactElement<CreditProps> | undefined
    return { plan, elements, keyMeter, credit }
  }

  it("a 2-line lyricist draws two left-aligned lines, the second below the first", () => {
    const { credit } = creditsFor({ lyricist: "Words one\nWords two" })
    const first = credit("hdr-lyricist-0")!
    const second = credit("hdr-lyricist-1")!
    expect(textOf(first)).toBe("Words one")
    expect(textOf(second)).toBe("Words two")
    expect(first.props.textAnchor).toBe("start")
    expect(second.props.y).toBeGreaterThan(first.props.y)
  })

  it("an arranger sits below a 2-line composer, right-aligned, drawn as typed", () => {
    const { credit } = creditsFor({ composer: "A\nB", arranger: "C" })
    const composerLast = credit("hdr-composer-1")!
    const arranger = credit("hdr-arranger-0")!
    expect(textOf(arranger)).toBe("C")
    expect(arranger.props.textAnchor).toBe("end")
    expect(arranger.props.y).toBeGreaterThan(composerLast.props.y)
  })

  it("composer and arranger lines share one font size", () => {
    const { credit } = creditsFor({ composer: "A", arranger: "SATB by C" })
    expect(credit("hdr-arranger-0")!.props.fontSize).toBe(credit("hdr-composer-0")!.props.fontSize)
  })

  it("single-line credits share the first baseline, arranger on the second", () => {
    const { credit } = creditsFor({ lyricist: "L", composer: "C", arranger: "A" })
    expect(credit("hdr-lyricist-0")!.props.y).toBe(credit("hdr-composer-0")!.props.y)
    expect(credit("hdr-arranger-0")!.props.y).toBeGreaterThan(credit("hdr-composer-0")!.props.y)
  })

  it.each([
    ["a 2-line lyricist", { lyricist: "a\nb" }, "hdr-lyricist-1"],
    ["a 2-line arranger under a 2-line composer", { composer: "a\nb", arranger: "c\nd" }, "hdr-arranger-1"],
    ["one composer and an arranger", { composer: "a", arranger: "b" }, "hdr-arranger-0"],
  ])("the first row starts below the last credit line (%s) and the key block sits below it", (_label, overrides, lastKey) => {
    const { plan, credit, keyMeter } = creditsFor(overrides)
    const last = credit(lastKey)!
    expect(keyMeter!.props.y).toBeGreaterThan(last.props.y)
    expect(flattenRows(plan)[0].y).toBeGreaterThan(last.props.y)
  })
})
