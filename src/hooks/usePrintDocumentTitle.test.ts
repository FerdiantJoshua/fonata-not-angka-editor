import { describe, it, expect } from "vitest"
import { createPrintTitleHandlers } from "./usePrintDocumentTitle"

describe("createPrintTitleHandlers", () => {
  it("sets the trimmed score title on beforeprint and restores the page title on afterprint", () => {
    const doc = { title: "Fonata" }
    const { onBeforePrint, onAfterPrint } = createPrintTitleHandlers(doc, () => "  Happy (Despicable Me 2)  ")
    onBeforePrint()
    expect(doc.title).toBe("Happy (Despicable Me 2)")
    onAfterPrint()
    expect(doc.title).toBe("Fonata")
  })

  it("falls back to 'Fonata' for a blank title", () => {
    const doc = { title: "Fonata" }
    const { onBeforePrint } = createPrintTitleHandlers(doc, () => "   ")
    onBeforePrint()
    expect(doc.title).toBe("Fonata")
  })

  it("a second beforeprint without afterprint doesn't lose the original title", () => {
    const doc = { title: "Fonata" }
    const { onBeforePrint, onAfterPrint } = createPrintTitleHandlers(doc, () => "Song")
    onBeforePrint()
    onBeforePrint()
    onAfterPrint()
    expect(doc.title).toBe("Fonata")
  })

  it("reads the latest score title at print time", () => {
    const doc = { title: "Fonata" }
    let title = "Old"
    const { onBeforePrint } = createPrintTitleHandlers(doc, () => title)
    title = "New"
    onBeforePrint()
    expect(doc.title).toBe("New")
  })
})
