// Version gate + migration registry (spec §3.18). Registry ships empty — 1.0→1.1
// is additive, no migration step needed — but the gate/resolver is built now,
// ahead of the first MAJOR bump that will need it (decision 3).
import { CURRENT_VERSION, type Score } from "@/src/model"

export interface Migration {
  from: string // source version, e.g. "1.0"
  to: string // target version, e.g. "2.0"
  migrate: (raw: unknown) => Score // transforms old shape to the new Score type
}

// Ordered by `from` version. Empty until the first MAJOR bump registers a step.
export const migrations: Migration[] = []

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
  while (cursor !== CURRENT_VERSION) {
    const step = migrations.find((m) => m.from === cursor)
    if (!step) return { ok: false, reason: "no-path" }
    chain.push(step)
    cursor = step.to
  }
  return { ok: true, chain }
}

export function applyMigrationChain(raw: unknown, chain: Migration[]): unknown {
  return chain.reduce((value, step) => step.migrate(value), raw)
}

// Older scores stored Measure.keyChange as a bare string. Normalizes it to
// { key, tonicMode: score.tonicMode } so mutations/renderers only ever see the
// object shape. Not a registered Migration — no file ever carried a version this
// shape belongs to (decision 3) — so it runs unconditionally, ahead of the gate.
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

export function normalizeKeyChange(score: Score): Score {
  let changed = false
  const parts = score.parts.map((p) => {
    let partChanged = false
    const measures = p.measures.map((m) => {
      const kc = m.keyChange as unknown
      if (typeof kc === "string") {
        partChanged = true
        return { ...m, keyChange: { key: kc, tonicMode: score.tonicMode } }
      }
      return m
    })
    if (!partChanged) return p
    changed = true
    return { ...p, measures }
  })
  return changed ? { ...score, parts } : score
}
