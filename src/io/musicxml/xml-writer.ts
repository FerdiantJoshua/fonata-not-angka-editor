// Tiny XML writer. Output is deterministic: same tree in → same bytes out.
//
// Rules:
// - Attributes keep insertion order. `undefined` values are dropped.
// - Indent is 2 spaces per level.
// - Text elements stay on one line: <step>C</step>.
// - Empty elements self-close: <chord/>.

export interface XmlNode {
  name: string
  attrs: [string, string][]
  children: XmlNode[]
  text: string | null
}

export type XmlAttrs = Record<string, string | number | undefined>
export type XmlChild = XmlNode | null | false | undefined

const INDENT = "  "

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
}

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ESCAPES[character])
}

// el("note", {}, [child, ...]) → element with children.
// el("step", {}, "C")          → element with text.
// el("chord")                  → empty element.
export function el(name: string, attrs: XmlAttrs = {}, content?: XmlChild[] | string | number): XmlNode {
  const attrPairs: [string, string][] = []
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined) attrPairs.push([key, String(value)])
  }
  if (typeof content === "string" || typeof content === "number") {
    return { name, attrs: attrPairs, children: [], text: String(content) }
  }
  const children = (content ?? []).filter((child): child is XmlNode => Boolean(child))
  return { name, attrs: attrPairs, children, text: null }
}

function renderAttrs(node: XmlNode): string {
  return node.attrs.map(([key, value]) => ` ${key}="${escapeXml(value)}"`).join("")
}

function renderNode(node: XmlNode, depth: number, lines: string[]): void {
  const pad = INDENT.repeat(depth)
  const open = `${pad}<${node.name}${renderAttrs(node)}`
  if (node.text !== null) {
    lines.push(`${open}>${escapeXml(node.text)}</${node.name}>`)
  } else if (node.children.length === 0) {
    lines.push(`${open}/>`)
  } else {
    lines.push(`${open}>`)
    for (const child of node.children) renderNode(child, depth + 1, lines)
    lines.push(`${pad}</${node.name}>`)
  }
}

const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>'
const PARTWISE_DOCTYPE =
  '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">'

export function renderXmlDocument(root: XmlNode): string {
  const lines: string[] = [XML_DECLARATION, PARTWISE_DOCTYPE]
  renderNode(root, 0, lines)
  return lines.join("\n") + "\n"
}
