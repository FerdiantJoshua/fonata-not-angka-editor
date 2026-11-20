import { describe, it, expect } from "vitest"
import { XMLParser } from "fast-xml-parser"
import { el, escapeXml, renderXmlDocument } from "./xml-writer"

describe("escapeXml", () => {
  it("escapes & < > \" '", () => {
    expect(escapeXml(`& < > " '`)).toBe("&amp; &lt; &gt; &quot; &apos;")
  })
})

describe("renderXmlDocument", () => {
  it("writes the declaration and the partwise DOCTYPE first", () => {
    const xml = renderXmlDocument(el("score-partwise", { version: "4.0" }))
    const lines = xml.split("\n")
    expect(lines[0]).toBe('<?xml version="1.0" encoding="UTF-8"?>')
    expect(lines[1]).toContain("<!DOCTYPE score-partwise")
    expect(lines[2]).toBe('<score-partwise version="4.0"/>')
  })

  it("self-closes empty elements and drops undefined attributes", () => {
    const xml = renderXmlDocument(el("a", { keep: 1, drop: undefined }, [el("chord")]))
    expect(xml).toContain('<a keep="1">')
    expect(xml).toContain("  <chord/>")
  })

  it("indents nested elements by 2 spaces", () => {
    const xml = renderXmlDocument(el("a", {}, [el("b", {}, [el("c", {}, "x")])]))
    expect(xml).toContain("<a>\n  <b>\n    <c>x</c>\n  </b>\n</a>")
  })

  it("skips null and false children", () => {
    const xml = renderXmlDocument(el("a", {}, [null, false, undefined, el("b")]))
    expect(xml).toContain("<a>\n  <b/>\n</a>")
  })

  it("escapes text and attributes, and parses back", () => {
    const tricky = `Tom & "Jerry" <it's>`
    const xml = renderXmlDocument(el("score-partwise", { title: tricky }, [el("t", {}, tricky)]))
    const parsed = new XMLParser({ ignoreAttributes: false }).parse(xml)
    expect(parsed["score-partwise"]["@_title"]).toBe(tricky)
    expect(parsed["score-partwise"].t).toBe(tricky)
  })
})
