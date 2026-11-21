// Version gate + migration registry (spec §3.18).
import { CURRENT_VERSION, type Score, type MeasureProperty } from "@/src/model"
import { createMeasure, effectiveTimeSignatures } from "@/src/model/accessors"

export interface Migration {
  from: string // source version, e.g. "1.0"
  to: string // target version, e.g. "2.0"
  migrate: (raw: unknown) => { result: unknown; issues: string[] } // transforms old shape to the new Score type
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

// 1.4 measures carried these five attributes duplicated across every part, plus `index`.
interface LegacyMeasure {
  index?: number
  notes?: unknown[]
  barlineEnd?: unknown
  timeSignatureChange?: unknown
  keyChange?: unknown
  collapsed?: unknown
  collapseGroupSize?: unknown
}

const ATTRIBUTE_FIELDS = ["barlineEnd", "timeSignatureChange", "keyChange", "collapsed", "collapseGroupSize"] as const

// Lifts each measure's five score-wide attributes into Score.measureProperties (D1/D2), folds
// legacy bare-string keyChange normalization in at the last point the pre-2.0 shape is in hand
// (D5), resolves disagreeing parts to parts[0] with the divergence reported (D6), and pads
// ragged part measure counts up to the longest before stripping the five fields off every part.
function migrate_1_4_to_2_0(raw: unknown): { result: unknown; issues: string[] } {
  if (!isRecord(raw) || !Array.isArray(raw.parts)) return { result: raw, issues: [] }

  const issues: string[] = []
  const tonicMode = raw.tonicMode
  const parts = raw.parts as Array<Record<string, unknown>>
  const partMeasureLists = parts.map((p) => (Array.isArray(p.measures) ? (p.measures as LegacyMeasure[]) : []))
  const maxCount = Math.max(0, ...partMeasureLists.map((ms) => ms.length))

  const measureProperties: MeasureProperty[] = []
  for (let i = 0; i < maxCount; i++) {
    // parts[0] wins on disagreement (D6); if parts[0] itself lacks this index, fall back to
    // the first part that has one so nothing padded-away is silently defaulted.
    const measuresAtIndex = partMeasureLists.map((ms) => ms[i]).filter((m): m is LegacyMeasure => m !== undefined)
    const source = partMeasureLists[0]?.[i] ?? measuresAtIndex[0]
    if (!source) {
      measureProperties.push({
        barlineEnd: "normal",
        timeSignatureChange: null,
        keyChange: null,
        collapsed: false,
        collapseGroupSize: null,
        repeatStart: false,
        repeatEnd: false,
        repetitionCount: null,
        partialLength: null,
      })
      continue
    }

    for (const field of ATTRIBUTE_FIELDS) {
      for (const other of measuresAtIndex) {
        if (other === source) continue
        if (JSON.stringify(other[field]) !== JSON.stringify(source[field])) {
          issues.push(
            `measureProperties[${i}].${field}: parts disagree on this value; using parts[0]'s value`,
          )
        }
      }
    }

    const rawKeyChange = source.keyChange
    const keyChange =
      typeof rawKeyChange === "string" ? { key: rawKeyChange, tonicMode } : (rawKeyChange ?? null)

    measureProperties.push({
      barlineEnd: (source.barlineEnd as MeasureProperty["barlineEnd"]) ?? "normal",
      timeSignatureChange: (source.timeSignatureChange as MeasureProperty["timeSignatureChange"]) ?? null,
      keyChange: keyChange as MeasureProperty["keyChange"],
      collapsed: Boolean(source.collapsed),
      collapseGroupSize: (source.collapseGroupSize as number | null) ?? null,
      repeatStart: false,
      repeatEnd: false,
      repetitionCount: null,
      partialLength: null,
    })
  }

  const partialScore = { ...raw, measureProperties } as unknown as Score
  const tsPerMeasure = effectiveTimeSignatures(partialScore)

  const newParts = parts.map((p, pi) => {
    const measures = partMeasureLists[pi]
    const strippedMeasures = measures.map((m) => ({ notes: m.notes ?? [] }))
    // Pad ragged parts up to maxCount with rest-filled measures — content is never truncated.
    for (let i = strippedMeasures.length; i < maxCount; i++) {
      strippedMeasures.push(createMeasure(tsPerMeasure[i] ?? (raw.timeSignature as Score["timeSignature"])))
    }
    return { ...p, measures: strippedMeasures }
  })

  return {
    result: { ...raw, parts: newParts, measureProperties, version: "2.0" },
    issues,
  }
}

// The retired repeatOpen/repeatClose barlineEnd values have no reliable reading — the
// author's intent (repeat opens/closes here) and the rendered pixels (painted at the
// opposite edge, since barlineEnd always draws at a measure's right edge) disagree, and
// the value was never settable from the UI so no file carries real authoring intent.
// Coercing to "normal" with a reported issue is honest; translating would silently move
// a mark based on a guess (see decision-history.md).
function migrate_2_0_to_3_0(raw: unknown): { result: unknown; issues: string[] } {
  if (!isRecord(raw) || !Array.isArray(raw.measureProperties)) return { result: raw, issues: [] }

  const issues: string[] = []
  const measureProperties = (raw.measureProperties as Array<Record<string, unknown>>).map((mp, i) => {
    const next: Record<string, unknown> = {
      ...mp,
      repeatStart: mp.repeatStart ?? false,
      repeatEnd: mp.repeatEnd ?? false,
      repetitionCount: mp.repetitionCount ?? null,
    }
    if (next.barlineEnd === "repeatOpen" || next.barlineEnd === "repeatClose") {
      issues.push(`measureProperties[${i}].barlineEnd: retired value "${next.barlineEnd}" coerced to "normal"`)
      next.barlineEnd = "normal"
    }
    return next
  })

  return {
    result: { ...raw, measureProperties, voltas: Array.isArray(raw.voltas) ? raw.voltas : [], version: "3.0" },
    issues,
  }
}

// Ordered by `from` version.
export const migrations: Migration[] = [
  { from: "1.4", to: "2.0", migrate: migrate_1_4_to_2_0 },
  { from: "2.0", to: "3.0", migrate: migrate_2_0_to_3_0 },
]

function parseVersion(version: string): { major: number; minor: number } {
  const [major, minor] = version.split(".").map((part) => Number.parseInt(part, 10))
  return { major: major || 0, minor: minor || 0 }
}

export type MigrationResolution =
  | { ok: true; chain: Migration[] }
  | { ok: false; reason: "newer-version" | "no-path" }

// Resolves the chain from fromVersion to CURRENT_VERSION. Same-MAJOR diffs need no
// chain — schema .default()s handle new optional fields (MINOR rule, §3.18).
export function resolveMigrationChain(fromVersion: string): MigrationResolution {
  const from = parseVersion(fromVersion)
  const current = parseVersion(CURRENT_VERSION)

  if (from.major > current.major || (from.major === current.major && from.minor > current.minor)) {
    return { ok: false, reason: "newer-version" }
  }

  if (from.major === current.major) {
    return { ok: true, chain: [] }
  }

  const chain: Migration[] = []
  let cursor = fromVersion
  while (parseVersion(cursor).major !== current.major) {
    // Matched by MAJOR version, not exact string: a MAJOR bump's shape change applies
    // uniformly to every MINOR revision of the prior major (they share the old shape).
    const cursorMajor = parseVersion(cursor).major
    const step = migrations.find((m) => parseVersion(m.from).major === cursorMajor)
    if (!step) return { ok: false, reason: "no-path" }
    chain.push(step)
    cursor = step.to
  }
  return { ok: true, chain }
}

export function applyMigrationChain(raw: unknown, chain: Migration[]): { result: unknown; issues: string[] } {
  let result = raw
  const issues: string[] = []
  for (const step of chain) {
    const out = step.migrate(result)
    result = out.result
    issues.push(...out.issues)
  }
  return { result, issues }
}

// Score.composerLabel was retired in v3.10 (the composer is drawn as typed). Same-MAJOR
// versions get no migration chain, so this runs on every loaded score instead: an older file's
// label is prepended to its composer, joined by a space, and the key is dropped. A label with
// no composer had nothing to attach to (it never rendered), so it is dropped. Idempotent.
export function foldLegacyComposerLabel(raw: unknown): unknown {
  if (!isRecord(raw) || !("composerLabel" in raw)) return raw
  const { composerLabel, ...rest } = raw
  const label = typeof composerLabel === "string" ? composerLabel.trim() : ""
  const composer = typeof rest.composer === "string" ? rest.composer : null
  if (label === "" || composer === null || composer.trim() === "") return rest
  return { ...rest, composer: `${label} ${composer}` }
}

// Part.hideEmptyVerses is new in v1.3 (schema default: null). A score saved before this
// field existed reads back as null; normalize it to true so pre-existing scores keep the
// already-shipped hide-empty-verse rendering instead of silently reverting to "show all"
// the next time they're opened. A fresh part (created after this field existed) is given
// an explicit false at creation time and is left untouched here.
export function normalizeHideEmptyVerses(score: Score): Score {
  let changed = false
  const parts = score.parts.map((p) => {
    if (p.hideEmptyVerses !== null) return p
    changed = true
    return { ...p, hideEmptyVerses: true }
  })
  return changed ? { ...score, parts } : score
}
