import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { parseNotangka, serializeNotangka } from "./notangka-file"
import { hasPickup, displayBarNumber } from "@/src/model/accessors"
import { computeLayout } from "@/src/renderer/layout"
import { CURRENT_VERSION } from "@/src/model"

const SAMPLE_DIR = resolve(__dirname, "../../sample")

const AT_3_0 = [
  "Demo Score.notangka",
  "KJ 34 - Di Salib Yesus di Kalvari v2.notangka",
  "KJ 34 - Di Salib Yesus di Kalvari.notangka",
  "Lord, I Stretch My Hands to You.notangka",
  "Sample_002.notangka",
]

describe("sample fixtures at 3.0 open directly", () => {
  it.each(AT_3_0)("%s opens as a real .notangka envelope at the current version", (name) => {
    const text = readFileSync(resolve(SAMPLE_DIR, name), "utf8")
    const result = parseNotangka(text)
    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.version).toBe("3.0")
    }
  })
})

describe("test.notangka stays at v2.0 permanently", () => {
  it("still opens, and exercises the 2.0 -> 3.0 migration's repeatOpen coercion on load", () => {
    const text = readFileSync(resolve(SAMPLE_DIR, "test.notangka"), "utf8")
    const raw = JSON.parse(text)
    expect(raw.version).toBe("2.0")
    expect(raw.score.measureProperties[0].barlineEnd).toBe("repeatOpen")

    const result = parseNotangka(text)
    expect(result.kind).toBe("soft-failure")
    if (result.kind === "soft-failure") {
      expect(result.score.version).toBe("3.0")
      expect(result.score.measureProperties[0].barlineEnd).toBe("normal")
      expect(result.issues.some((issue) => issue.includes("repeatOpen"))).toBe(true)
    }
  })
})

describe("converted sample files", () => {
  it("demo-score-sample.json opens as a real .notangka envelope", () => {
    const text = readFileSync(resolve(SAMPLE_DIR, "demo-score-sample.json"), "utf8")
    const result = parseNotangka(text)
    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.title).toBe("Demo Score")
      expect(result.score.displaySettings.pageSize).toBe("A4")
      expect(result.score.displaySettings.showBarNumbers).toBe(true)
    }
  })

  it("bagimu-negri-sample.json opens as a real .notangka envelope", () => {
    const text = readFileSync(resolve(SAMPLE_DIR, "bagimu-negri-sample.json"), "utf8")
    const result = parseNotangka(text)
    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.title).toBe("Bagimu Negeri")
    }
  })
})

describe("Score_001.notangka stays at v1.4 permanently", () => {
  it("still opens, and exercises the full 1.4 -> 2.0 -> 3.0 migration chain on load", () => {
    const text = readFileSync(resolve(SAMPLE_DIR, "Score_001.notangka"), "utf8")
    const raw = JSON.parse(text)
    expect(raw.version).toBe("1.4")

    // This fixture also carries the retired repeatOpen/repeatClose barlineEnd values, so
    // the 2.0 -> 3.0 step's coercion reports issues here too, alongside the 1.4 -> 2.0 step.
    const result = parseNotangka(text)
    expect(result.kind).toBe("soft-failure")
    if (result.kind === "soft-failure") {
      expect(result.score.version).toBe("3.0")
      expect(result.score.measureProperties.length).toBe(result.score.parts[0].measures.length)
      expect(result.issues.some((issue) => issue.includes("repeatOpen"))).toBe(true)
    }
  })
})

describe("pickup-sample.json (anacrusis)", () => {
  const text = readFileSync(resolve(SAMPLE_DIR, "pickup-sample.json"), "utf8")

  it("loads with a 1-beat pickup numbered from 0", () => {
    const result = parseNotangka(text)
    expect(result.kind).toBe("success")
    if (result.kind !== "success") return
    expect(hasPickup(result.score)).toBe(true)
    expect(displayBarNumber(result.score, 0)).toBe(0)
    expect(result.score.parts[0].lyricLines[0].syllables["s0-0"].text).toBe("Hal-")
  })

  it("round-trips unchanged and renders with no invalid measures", () => {
    const first = parseNotangka(text)
    if (first.kind !== "success") throw new Error("sample failed to load")
    const second = parseNotangka(serializeNotangka(first.score, {}))
    expect(second.kind).toBe("success")
    if (second.kind === "success") expect(second.score).toEqual({ ...first.score, version: CURRENT_VERSION })
    expect(computeLayout(first.score, 1000).invalidMeasures.size).toBe(0)
  })
})
