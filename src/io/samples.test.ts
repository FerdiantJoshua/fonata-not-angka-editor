import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { parseNotangka } from "./notangka-file"

const SAMPLE_DIR = resolve(__dirname, "../../sample")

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
