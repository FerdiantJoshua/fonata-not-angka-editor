// MusicXML text → an ordered element tree.
//
// - fast-xml-parser runs with preserveOrder, because meaning depends on sibling order:
//   <note>, <backup>, <forward>, <direction> and <harmony> interleave inside <measure>.
// - Later modules only see XmlElement, never the parser's own shape.
// - Compressed (.mxl) bytes are unpacked first (../mxl), then read like any other file.
// - Each rejection has its own error kind (see MusicXmlImportError).
import { XMLParser, XMLValidator } from "fast-xml-parser"
import { isZip, unpackMxl } from "../mxl"

export type ImportErrorKind = "broken" | "timewise" | "archive" | "too-large" | "no-music"

const ERROR_MESSAGE: Record<ImportErrorKind, string> = {
  broken: "That file couldn't be read as MusicXML.",
  timewise: "Only partwise MusicXML can be imported.",
  archive: "That compressed MusicXML file couldn't be read.",
  "too-large": "That file is too large to import.",
  "no-music": "That file has no part with notes or rests in it.",
}

export class MusicXmlImportError extends Error {
  readonly kind: ImportErrorKind
  constructor(kind: ImportErrorKind) {
    super(ERROR_MESSAGE[kind])
    this.name = "MusicXmlImportError"
    this.kind = kind
  }
}

export interface XmlElement {
  name: string
  attrs: Record<string, string>
  children: XmlElement[]
  text: string   // own text, trimmed; "" when the element only holds children
}

export function child(element: XmlElement, name: string): XmlElement | undefined {
  return element.children.find((candidate) => candidate.name === name)
}

export function children(element: XmlElement, name?: string): XmlElement[] {
  return name === undefined ? element.children : element.children.filter((candidate) => candidate.name === name)
}

// Text of the named child, or undefined when there is no such child.
export function childText(element: XmlElement, name: string): string | undefined {
  return child(element, name)?.text
}

export function childNumber(element: XmlElement, name: string): number | undefined {
  const text = childText(element, name)
  if (text === undefined || text === "") return undefined
  const value = Number(text)
  return Number.isFinite(value) ? value : undefined
}

const ATTRIBUTE_PREFIX = "@_"
const ATTRIBUTES_KEY = ":@"
const TEXT_KEY = "#text"

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: ATTRIBUTE_PREFIX,
  parseTagValue: false,        // keep "01" and "1.0" as written
  parseAttributeValue: false,
  processEntities: true,       // only the built-in &amp; &lt; … — the parser never loads an external DTD
  trimValues: true,
})

type RawNode = Record<string, unknown>

function toElement(raw: RawNode): XmlElement | null {
  const name = Object.keys(raw).find((key) => key !== ATTRIBUTES_KEY)
  if (name === undefined || name === TEXT_KEY || name.startsWith("?")) return null
  const rawAttributes = (raw[ATTRIBUTES_KEY] ?? {}) as Record<string, string>
  const attrs: Record<string, string> = {}
  for (const [key, value] of Object.entries(rawAttributes)) {
    attrs[key.startsWith(ATTRIBUTE_PREFIX) ? key.slice(ATTRIBUTE_PREFIX.length) : key] = String(value)
  }
  const childNodes = (raw[name] ?? []) as RawNode[]
  const elements: XmlElement[] = []
  const texts: string[] = []
  for (const node of childNodes) {
    if (TEXT_KEY in node) texts.push(String(node[TEXT_KEY]))
    else {
      const element = toElement(node)
      if (element) elements.push(element)
    }
  }
  return { name, attrs, children: elements, text: texts.join(" ").trim() }
}

// Bytes (or already-decoded text) → the <score-partwise> element.
export function readMusicXml(input: Uint8Array | string): XmlElement {
  let text: string
  if (typeof input === "string") {
    text = input
  } else {
    if (isZip(input)) {
      const unpacked = unpackMxl(input)
      if (!unpacked.ok) throw new MusicXmlImportError(unpacked.reason)
      text = unpacked.text
    } else {
      text = new TextDecoder("utf-8").decode(input)
    }
  }
  text = text.replace(/^﻿/, "")

  if (XMLValidator.validate(text) !== true) throw new MusicXmlImportError("broken")
  let parsed: RawNode[]
  try {
    parsed = parser.parse(text) as RawNode[]
  } catch {
    throw new MusicXmlImportError("broken")
  }
  const root = parsed.map(toElement).find((element): element is XmlElement => element !== null)
  if (!root) throw new MusicXmlImportError("broken")
  if (root.name === "score-timewise") throw new MusicXmlImportError("timewise")
  if (root.name !== "score-partwise") throw new MusicXmlImportError("broken")

  const hasMusic = children(root, "part").some((part) =>
    children(part, "measure").some((measure) =>
      measure.children.some((item) => item.name === "note")))
  if (!hasMusic) throw new MusicXmlImportError("no-music")
  return root
}
