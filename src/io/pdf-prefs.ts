// Print settings, kept in `exportPrefs.pdf`. Same pattern as musicxml/prefs.ts:
// - ExportPrefs stays an untyped record, so the file schema is unchanged.
// - Read: each field is checked alone. A bad field falls back to its default.
// - Write: other exportPrefs keys are kept.
import type { ExportPrefs } from "./notangka-file"

export const PDF_PREFS_KEY = "pdf"

export interface PdfPrefs {
  customLayout: boolean   // main switch; every other field is inert while it is off
  stretchRows: boolean
  alignBarlines: boolean
  verseNumbers: boolean
  hidePartLabels: boolean
  keyTempoOneLine: boolean
  fillPageHeight: boolean
}

// customLayout is off so an old score prints as it always did.
export const DEFAULT_PDF_PREFS: PdfPrefs = {
  customLayout: false,
  stretchRows: true,
  alignBarlines: true,
  verseNumbers: true,
  hidePartLabels: true,
  keyTempoOneLine: true,
  fillPageHeight: true,
}

const PDF_PREF_FIELDS = Object.keys(DEFAULT_PDF_PREFS) as (keyof PdfPrefs)[]

export function readPdfPrefs(exportPrefs: ExportPrefs): PdfPrefs {
  const raw = exportPrefs[PDF_PREFS_KEY]
  const record = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  const prefs = { ...DEFAULT_PDF_PREFS }
  for (const field of PDF_PREF_FIELDS) {
    const value = record[field]
    if (typeof value === "boolean") prefs[field] = value
  }
  return prefs
}

export function withPdfPrefs(exportPrefs: ExportPrefs, value: PdfPrefs): ExportPrefs {
  return { ...exportPrefs, [PDF_PREFS_KEY]: value }
}

export function samePdfPrefs(a: PdfPrefs, b: PdfPrefs): boolean {
  return PDF_PREF_FIELDS.every((field) => a[field] === b[field])
}
