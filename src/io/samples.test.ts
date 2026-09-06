import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { parseNotangka } from "./notangka-file"

const SAMPLE_DIR = resolve(__dirname, "../../sample")

const AT_2_0 = [
  "Demo Score.notangka",
  "KJ 34 - Di Salib Yesus di Kalvari v2.notangka",
  "KJ 34 - Di Salib Yesus di Kalvari.notangka",
  "Lord, I Stretch My Hands to You.notangka",
  "Sample_002.notangka",
  "test.notangka",
]

describe("sample fixtures at 2.0 open directly", () => {
  it.each(AT_2_0)("%s opens as a real .notangka envelope at the current version", (name) => {
    const text = readFileSync(resolve(SAMPLE_DIR, name), "utf8")
    const result = parseNotangka(text)
    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.version).toBe("2.0")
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
  it("still opens, and exercises the 1.4 -> 2.0 migration path on load", () => {
    const text = readFileSync(resolve(SAMPLE_DIR, "Score_001.notangka"), "utf8")
    const raw = JSON.parse(text)
    expect(raw.version).toBe("1.4")

    const result = parseNotangka(text)
    expect(result.kind).toBe("success")
    if (result.kind === "success") {
      expect(result.score.version).toBe("2.0")
      expect(result.score.measureProperties.length).toBe(result.score.parts[0].measures.length)
    }
  })
})
