// Mirrors Score (types.ts) by hand — types.ts stays canonical, this only validates
// untrusted input at file-open/hydration. Design decision 7.
import { z } from "zod"
import type { Score } from "@/src/model"
import { MIN_TUPLET_ACTUAL, MAX_TUPLET_ACTUAL } from "@/src/model"
import { REHEARSAL_TEXT_MAX_LENGTH } from "@/src/model/mutations"

const durationSchema = z.enum(["whole", "half", "quarter", "eighth", "sixteenth", "thirtysecond"])
const accidentalSchema = z.enum(["sharp", "flat", "natural"])
const articulationMarkSchema = z.enum(["accent", "staccato", "tenuto", "fermata"])
const annotationTypeSchema = z.enum(["dynamic", "text", "modulationCue", "tempoChange", "hairpin", "navigation", "rehearsal"])
const barlineTypeSchema = z.enum(["normal", "double", "final", "heavy", "double-heavy"])
const tonicModeSchema = z.enum(["do", "la", "sol", "mi", "re", "fa", "ti"])
const pageSizeSchema = z.enum(["A4", "Letter", "A3"])

const keySignatureSchema = z.object({
  type: z.enum(["fifths", "fourths"]).nullable(),
  value: z.number(),
})

const keyChangeSchema = z.object({
  key: z.string(),
  tonicMode: tonicModeSchema,
  italic: z.boolean().optional(),
  bold: z.boolean().optional(),
})

const divisiPitchSchema = z.object({
  degree: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7)]),
  octave: z.number().int(),
  accidental: accidentalSchema.nullable(),
})

const noteSchema = z.object({
  id: z.string(),
  type: z.enum(["note", "rest", "dot"]),
  degree: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7)]).nullable(),
  octave: z.number(),
  accidental: accidentalSchema.nullable(),
  duration: durationSchema,
  voice: z.number(),
  tuplet: z
    .object({
      position: z.enum(["start", "middle", "end"]),
      // v3.8: whole number inside the shared tuplet bounds. Guards the chord tick unit, which is
      // built from the same bounds: a larger or fractional tuplet would not land on a whole tick.
      ratio: z.object({ actual: z.number().int().min(MIN_TUPLET_ACTUAL).max(MAX_TUPLET_ACTUAL), normal: z.number() }),
    })
    .nullable(),
  tied: z.boolean(),
  articulations: z.array(articulationMarkSchema),
  // v3.7; no default so older files round-trip unchanged.
  divisi: z.array(divisiPitchSchema).min(1).max(2).optional(),
}).refine((note) => note.divisi === undefined || note.type === "note", {
  message: "divisi is only allowed on type \"note\"",
  path: ["divisi"],
})

const measureSchema = z.object({
  notes: z.array(noteSchema),
})

const measurePropertySchema = z.object({
  barlineEnd: barlineTypeSchema,
  timeSignatureChange: z.object({
    numerator: z.number(),
    denominator: z.number(),
    italic: z.boolean().optional(),
    bold: z.boolean().optional(),
  }).nullable(),
  keyChange: keyChangeSchema.nullable(),
  collapsed: z.boolean(),
  collapseGroupSize: z.number().nullable(),
  repeatStart: z.boolean(),
  repeatEnd: z.boolean(),
  repetitionCount: z.number().int().positive().nullable(),
  // v3.4; default fills older files.
  partialLength: z.object({
    numerator: z.number().int().positive(),
    denominator: z.union([z.literal(2), z.literal(4), z.literal(8), z.literal(16), z.literal(32)]),
  }).nullable().default(null),
})

const voltaSchema = z.object({
  id: z.string(),
  startIndex: z.number(),
  endIndex: z.number(),
  text: z.string(),
})

// v3.8. Bounds (measure range, one chord per position) are cross-item rules: see superRefine.
const chordSymbolSchema = z.object({
  id: z.string(),
  measureIndex: z.number().int().nonnegative(),
  tickOffset: z.number().int().nonnegative(),
  text: z.string().min(1),
})

// v3.11. Cross-item rules (bar range, one per bar): see superRefine. A position past the bar's end
// is allowed, because a later meter edit can cause it. Layout ignores such a break.
const midBarBreakSchema = z.object({
  measureIndex: z.number().int().nonnegative(),
  eighthOffset: z.number().int().min(1),
  kind: z.enum(["line", "page"]),
  barline: z.enum(["none", "normal", "double", "final", "heavy", "double-heavy"]),
})

const syllableSchema = z.object({
  text: z.string(),
  connector: z.enum(["hyphen", "extend", "none"]),
})

const lyricLineSchema = z.object({
  verseNumber: z.number(),
  syllables: z.record(z.string(), syllableSchema),
})

const partSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  visible: z.boolean(),
  measures: z.array(measureSchema),
  lyricLines: z.array(lyricLineSchema),
  // Added in v1.3 — .default(null) is the defaulting mechanism for scores saved at 1.2 or
  // earlier; normalizeHideEmptyVerses then maps null → true on load (decision: preserve
  // the already-shipped hide-empty-verse rendering for pre-existing scores).
  hideEmptyVerses: z.boolean().nullable().default(null),
  // Added in v3.1 — absent means false (today's rendering), so no migration step.
  hideWhenEmpty: z.boolean().default(false),
})

const slurSchema = z.object({
  id: z.string(),
  partId: z.string(),
  startNoteId: z.string(),
  endNoteId: z.string(),
  direction: z.enum(["above", "below"]),
})

const annotationSchema = z.object({
  id: z.string(),
  partId: z.string().nullable(),
  measureIndex: z.number(),
  noteId: z.string().nullable(),
  // Added in v1.4 — .default(null): pre-1.4 scores had only point annotations.
  endNoteId: z.string().nullable().default(null),
  type: annotationTypeSchema,
  value: z.string(),
  italic: z.boolean(),
  // Added in v3.2 — optional, absent = false (kept absent so older files round-trip unchanged).
  bold: z.boolean().optional(),
})

// pageSize/showBarNumbers added in v1.1 — .default() here is the defaulting mechanism
// for scores saved at 1.0 (MINOR bumps only add optional fields, decision 3).
const displaySettingsSchema = z.object({
  fontSize: z.number(),
  lineSpacing: z.number(),
  voiceRowHeight: z.number(),
  voiceLabelWidth: z.number(),
  margins: z.object({
    top: z.number(),
    right: z.number(),
    bottom: z.number(),
    left: z.number(),
  }),
  pageSize: pageSizeSchema.default("A4"),
  showBarNumbers: z.boolean().default(true),
  showAllPartsOnFirstSystem: z.boolean().default(false),   // added in v3.1
  rowSpacing: z.number().default(0),                      // added in v3.3
  lyricFontSize: z.number().nullable().default(null),      // added in v3.3
  lyricSyllableMargin: z.number().default(1.5),            // added in v3.5
  showChords: z.boolean().default(true),                   // added in v3.8
  titleCreditGap: z.number().min(0).default(0),            // added in v3.9
  // Print finishing, added in v3.11
  stretchRows: z.boolean().default(false),
  alignBarlines: z.boolean().default(false),
  fillPageHeight: z.boolean().default(false),
  showVerseNumbers: z.boolean().default(false),
  hidePartLabels: z.boolean().default(false),
  keyTempoOneLine: z.boolean().default(false),
})

export const scoreSchema = z.object({
  id: z.string(),
  version: z.string(),
  title: z.string(),
  subtitle: z.string().nullable(),
  composer: z.string().nullable(),
  lyricist: z.string().nullable(),
  arranger: z.string().nullable(),
  footerText: z.string().nullable(),
  keySignature: keySignatureSchema,
  tonicMode: tonicModeSchema,
  timeSignature: z.object({ numerator: z.number(), denominator: z.number() }),
  tempo: z.object({ bpm: z.number(), label: z.string().nullable() }),
  parts: z.array(partSchema),
  measureProperties: z.array(measurePropertySchema),
  layoutMode: z.literal("onePerRow"),
  measuresPerRow: z.number(),
  lineBreaks: z.array(z.number()),
  // Added in v1.2 — .default([]) is the defaulting mechanism for scores saved at 1.1 or earlier.
  pageBreaks: z.array(z.number()).default([]),
  // Added in v3.11 — .default([]) fills files saved at 3.10 or earlier.
  midBarBreaks: z.array(midBarBreakSchema).default([]),
  slurs: z.array(slurSchema),
  annotations: z.array(annotationSchema),
  voltas: z.array(voltaSchema),
  // Added in v3.8 — .default([]) fills files saved at 3.7 or earlier.
  chords: z.array(chordSymbolSchema).default([]),
  displaySettings: displaySettingsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
}).superRefine((score, ctx) => {
  // The length invariant can't be expressed by shape alone (D4) — enforced here so a
  // malformed file fails on load with a field-level message instead of a rendering fault.
  for (const part of score.parts) {
    if (part.measures.length !== score.measureProperties.length) {
      ctx.addIssue({
        code: "custom",
        path: ["measureProperties"],
        message: `measureProperties has ${score.measureProperties.length} entries but part "${part.id}" has ${part.measures.length} measures`,
      })
      return
    }
  }

  // Voltas can't overlap and can't be inverted — same reasoning as the length invariant
  // above: a shape-only schema can't express a cross-field/cross-item rule like this.
  score.voltas.forEach((volta, i) => {
    if (volta.startIndex > volta.endIndex) {
      ctx.addIssue({
        code: "custom",
        path: ["voltas", i],
        message: `volta "${volta.id}" has startIndex (${volta.startIndex}) after endIndex (${volta.endIndex})`,
      })
    }
    if (volta.startIndex < 0 || volta.endIndex >= score.measureProperties.length) {
      ctx.addIssue({
        code: "custom",
        path: ["voltas", i],
        message: `volta "${volta.id}" range [${volta.startIndex}, ${volta.endIndex}] is out of range for a score with ${score.measureProperties.length} measures`,
      })
    }
    for (let j = i + 1; j < score.voltas.length; j++) {
      const other = score.voltas[j]
      if (volta.startIndex <= other.endIndex && other.startIndex <= volta.endIndex) {
        ctx.addIssue({
          code: "custom",
          path: ["voltas", i],
          message: `volta "${volta.id}" overlaps volta "${other.id}"`,
        })
      }
    }
  })

  // Mid-bar breaks (v3.11): inside the score, one per bar.
  const brokenMeasures = new Set<number>()
  score.midBarBreaks.forEach((midBarBreak, i) => {
    if (midBarBreak.measureIndex >= score.measureProperties.length) {
      ctx.addIssue({
        code: "custom",
        path: ["midBarBreaks", i],
        message: `mid-bar break is at measure index ${midBarBreak.measureIndex}, past the last measure of a score with ${score.measureProperties.length} measures`,
      })
    }
    if (brokenMeasures.has(midBarBreak.measureIndex)) {
      ctx.addIssue({
        code: "custom",
        path: ["midBarBreaks", i],
        message: `measure index ${midBarBreak.measureIndex} has more than one mid-bar break`,
      })
    }
    brokenMeasures.add(midBarBreak.measureIndex)
  })

  // Chords (v3.8): inside the score, one per (measureIndex, tickOffset).
  const chordPositions = new Set<string>()
  score.chords.forEach((chord, i) => {
    if (chord.measureIndex >= score.measureProperties.length) {
      ctx.addIssue({
        code: "custom",
        path: ["chords", i],
        message: `chord "${chord.id}" is at measure index ${chord.measureIndex}, past the last measure of a score with ${score.measureProperties.length} measures`,
      })
    }
    const position = `${chord.measureIndex}:${chord.tickOffset}`
    if (chordPositions.has(position)) {
      ctx.addIssue({
        code: "custom",
        path: ["chords", i],
        message: `chord "${chord.id}" shares measure index ${chord.measureIndex} and tick ${chord.tickOffset} with another chord`,
      })
    }
    chordPositions.add(position)
  })

  // Rehearsal marks (v3.8): measure-anchored, all parts, 1-4 characters, one per measure.
  const rehearsalMeasures = new Set<number>()
  score.annotations.forEach((annotation, i) => {
    if (annotation.type !== "rehearsal") return
    if (annotation.partId !== null || annotation.noteId !== null || annotation.endNoteId !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["annotations", i],
        message: `rehearsal mark "${annotation.id}" must have partId, noteId and endNoteId all null`,
      })
    }
    if (annotation.value.length < 1 || annotation.value.length > REHEARSAL_TEXT_MAX_LENGTH) {
      ctx.addIssue({
        code: "custom",
        path: ["annotations", i, "value"],
        message: `rehearsal mark "${annotation.id}" must be 1 to ${REHEARSAL_TEXT_MAX_LENGTH} characters, got "${annotation.value}"`,
      })
    }
    if (rehearsalMeasures.has(annotation.measureIndex)) {
      ctx.addIssue({
        code: "custom",
        path: ["annotations", i],
        message: `measure index ${annotation.measureIndex} has more than one rehearsal mark`,
      })
    }
    rehearsalMeasures.add(annotation.measureIndex)
  })
})

// Drift guard: fails to type-check if scoreSchema stops matching Score. Won't catch
// a field the schema forgot to require — DEMO_SCORE round-trip test backstops that.
type _ScoreSchemaMatchesScore = z.infer<typeof scoreSchema> extends Score ? true : false
const _assertScoreSchemaMatchesScore: _ScoreSchemaMatchesScore = true
void _assertScoreSchemaMatchesScore
