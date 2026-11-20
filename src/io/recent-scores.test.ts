import { describe, expect, it } from "vitest"
import { planRecentScoresWrite, sortNewestFirst, type RecentScoreEntry } from "./recent-scores"

function entry(id: string, storedAt: string, contents = `score-${id}`): RecentScoreEntry {
  return { id, title: id, filename: "", storedAt, notInFile: false, contents }
}

describe("planRecentScoresWrite", () => {
  it("adds a new entry and deletes nothing while under the limit", () => {
    const existing = [entry("a", "2026-11-01T00:00:00Z")]
    const plan = planRecentScoresWrite(existing, entry("b", "2026-11-02T00:00:00Z"))
    expect(plan.put.id).toBe("b")
    expect(plan.deleteIds).toEqual([])
  })

  it("refreshes an entry with identical contents instead of adding a copy", () => {
    const existing = [entry("a", "2026-11-01T00:00:00Z", "same"), entry("b", "2026-11-02T00:00:00Z")]
    const plan = planRecentScoresWrite(existing, entry("new", "2026-11-03T00:00:00Z", "same"))
    expect(plan.put.id).toBe("a")
    expect(plan.put.storedAt).toBe("2026-11-03T00:00:00Z")
    expect(plan.deleteIds).toEqual([])
  })

  it("drops the oldest entries past the limit", () => {
    const existing = [entry("old", "2026-11-01T00:00:00Z"), entry("mid", "2026-11-02T00:00:00Z")]
    const plan = planRecentScoresWrite(existing, entry("new", "2026-11-03T00:00:00Z"), 2)
    expect(plan.deleteIds).toEqual(["old"])
  })
})

describe("sortNewestFirst", () => {
  it("orders by storedAt, newest first", () => {
    const sorted = sortNewestFirst([entry("a", "2026-11-01T00:00:00Z"), entry("c", "2026-11-03T00:00:00Z"), entry("b", "2026-11-02T00:00:00Z")])
    expect(sorted.map((e) => e.id)).toEqual(["c", "b", "a"])
  })
})
