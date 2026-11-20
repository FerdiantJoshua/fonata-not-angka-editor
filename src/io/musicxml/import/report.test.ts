import { describe, it, expect } from "vitest"
import { ReportCollector } from "./report"

describe("ReportCollector", () => {
  it("writes one line per kind with the bars it hit", () => {
    const report = new ReportCollector(false)
    report.add("graceNote", 1)
    report.add("graceNote", 1)
    report.add("graceNote", 8)
    expect(report.lines()).toEqual([{ kind: "graceNote", text: "3 grace notes were dropped, in bars 2 and 9" }])
  })

  it("lists at most 5 bars and says there are others", () => {
    const report = new ReportCollector(false)
    for (let measureIndex = 0; measureIndex < 8; measureIndex++) report.add("overfullBar", measureIndex)
    expect(report.lines()[0].text).toBe("8 bars hold more than their length and show as invalid, in bars 1, 2, 3, 4, 5 and others")
  })

  it("shows a pickup bar as bar 0", () => {
    const report = new ReportCollector(true)
    report.add("tieDropped", 0)
    expect(report.lines()[0].text).toBe("1 tie with no matching note after it was dropped, in bar 0")
  })

  it("is empty until something is added", () => {
    const report = new ReportCollector(false)
    expect(report.isEmpty).toBe(true)
    report.add("breaksIgnored", undefined, 5)
    expect(report.lines()).toEqual([{ kind: "breaksIgnored", text: "5 system or page breaks were ignored" }])
  })
})
