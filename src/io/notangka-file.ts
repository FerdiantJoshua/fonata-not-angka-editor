// Single bytes-to-Score pipeline shared by file open and localStorage hydration
// (decision 1). parseNotangka never decides policy — caller does.
import { CURRENT_VERSION, type Score } from "@/src/model"
import { scoreSchema } from "./score-schema"
import { resolveMigrationChain, applyMigrationChain, normalizeHideEmptyVerses, foldLegacyComposerLabel } from "./migrations"

export type ExportPrefs = Record<string, unknown>

export interface NotangkaEnvelope {
  format: "notangka"
  version: string
  score: Score
  exportPrefs: ExportPrefs
  savedAt: string
}

export type ParseResult =
  | { kind: "hard-failure"; reason: "invalid-json" | "unrecognized-shape" | "newer-version" | "no-migration-path"; message: string }
  | { kind: "soft-failure"; score: Score; issues: string[]; exportPrefs: ExportPrefs }
  | { kind: "success"; score: Score; exportPrefs: ExportPrefs }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function unrecognizedShape(): ParseResult {
  return {
    kind: "hard-failure",
    reason: "unrecognized-shape",
    message: "This file is not a recognised score file.",
  }
}

function invalidJson(): ParseResult {
  return {
    kind: "hard-failure",
    reason: "invalid-json",
    message: "This file is not valid JSON.",
  }
}

// Runs version gate + migration + normalization + schema validation on a
// disambiguated bare-score candidate — shared by all three input shapes.
function resolveScore(rawScore: unknown, exportPrefs: ExportPrefs): ParseResult {
  if (!isRecord(rawScore) || typeof rawScore.version !== "string") {
    return unrecognizedShape()
  }

  const resolution = resolveMigrationChain(rawScore.version)
  if (!resolution.ok) {
    if (resolution.reason === "newer-version") {
      return {
        kind: "hard-failure",
        reason: "newer-version",
        message: "This file was created with a newer version of the editor.",
      }
    }
    return {
      kind: "hard-failure",
      reason: "no-migration-path",
      message: "This file's format version cannot be opened by this version of the editor.",
    }
  }

  const { result: chained, issues: migrationIssues } = applyMigrationChain(rawScore, resolution.chain)
  const migrated = foldLegacyComposerLabel(chained)

  const validation = scoreSchema.safeParse(migrated)
  if (validation.success && migrationIssues.length === 0) {
    return { kind: "success", score: normalizeHideEmptyVerses(validation.data as Score), exportPrefs }
  }

  const schemaIssues = validation.success
    ? []
    : validation.error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
  return {
    kind: "soft-failure",
    score: normalizeHideEmptyVerses((validation.success ? validation.data : migrated) as Score),
    issues: [...migrationIssues, ...schemaIssues],
    exportPrefs,
  }
}

// Each branch is a positive discriminator on a field the other shapes lack (decision 2).
// `depth` bounds the storage-dump unwrap to one level.
function parseRawInput(raw: unknown, depth: number): ParseResult {
  if (!isRecord(raw)) return unrecognizedShape()

  if (depth === 0 && typeof raw["not-angka-score-v1"] === "string") {
    let inner: unknown
    try {
      inner = JSON.parse(raw["not-angka-score-v1"])
    } catch {
      return invalidJson()
    }
    return parseRawInput(inner, depth + 1)
  }

  if (raw.format === "notangka") {
    const exportPrefs = isRecord(raw.exportPrefs) ? raw.exportPrefs : {}
    return resolveScore(raw.score, exportPrefs)
  }

  if (Array.isArray(raw.parts)) {
    return resolveScore(raw, {})
  }

  return unrecognizedShape()
}

export function parseNotangka(text: string): ParseResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return invalidJson()
  }
  return parseRawInput(raw, 0)
}

export function serializeNotangka(score: Score, exportPrefs: ExportPrefs = {}): string {
  const envelope: NotangkaEnvelope = {
    format: "notangka",
    version: CURRENT_VERSION,
    score: { ...score, version: CURRENT_VERSION },
    exportPrefs,
    savedAt: new Date().toISOString(),
  }
  return JSON.stringify(envelope)  // compact — no whitespace, keeps saved files small
}
