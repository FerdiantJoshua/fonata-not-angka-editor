import type { Score, Note, Measure, LyricLine, Annotation, Slur } from "./types"
import { DEFAULT_DISPLAY_SETTINGS } from "./constants"

type Pos = "start" | "middle" | "end"

function n(
  id: string,
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7,
  dur: Note["duration"],
  opts: Partial<Pick<Note, "octave" | "accidental" | "voice" | "tuplet" | "tied" | "articulations">> = {},
): Note {
  return {
    id, type: "note", degree,
    octave: opts.octave ?? 0,
    accidental: opts.accidental ?? null,
    duration: dur,
    voice: opts.voice ?? 1,
    tuplet: opts.tuplet ?? null,
    tied: opts.tied ?? false,
    articulations: opts.articulations ?? [],
  }
}

function r(id: string, dur: Note["duration"], voice = 1): Note {
  return { id, type: "rest", degree: null, octave: 0, accidental: null, duration: dur, voice, tuplet: null, tied: false, articulations: [] }
}

function d(id: string, dur: Note["duration"], voice = 1): Note {
  return { id, type: "dot", degree: null, octave: 0, accidental: null, duration: dur, voice, tuplet: null, tied: false, articulations: [] }
}

function t32(pos: Pos): NonNullable<Note["tuplet"]> { return { position: pos, ratio: { actual: 3, normal: 2 } } }
function t54(pos: Pos): NonNullable<Note["tuplet"]> { return { position: pos, ratio: { actual: 5, normal: 4 } } }
function t76(pos: Pos): NonNullable<Note["tuplet"]> { return { position: pos, ratio: { actual: 7, normal: 6 } } }

function measure(
  index: number,
  notes: Note[],
  barlineEnd: Measure["barlineEnd"] = "normal",
  opts: Partial<Pick<Measure, "timeSignatureChange" | "keyChange" | "collapsed" | "collapseGroupSize">> = {},
): Measure {
  return {
    index, notes, barlineEnd,
    timeSignatureChange: opts.timeSignatureChange ?? null,
    keyChange: opts.keyChange ?? null,
    collapsed: opts.collapsed ?? false,
    collapseGroupSize: opts.collapseGroupSize ?? null,
  }
}

// ── Soprano measures (M0–M14) ──────────────────────────────────────────────
// DEFAULT_DIVISION=120; 4/4 = 480 ticks/measure; q=120 e=60 s=30 ts=15

const sopranoMeasures: Measure[] = [
  // M0: 4 quarters — repeatOpen barline
  // 120+120+120+120 = 480
  measure(0, [
    n("s0-0", 1, "quarter"),
    n("s0-1", 3, "quarter"),
    n("s0-2", 5, "quarter"),
    n("s0-3", 1, "quarter", { octave: 1 }),
  ], "repeatOpen"),

  // M1: 8 eighths — slur from s1-0→s1-7
  // 8×60 = 480
  measure(1, [
    n("s1-0", 5, "eighth"),
    n("s1-1", 1, "eighth", { octave: 1 }),
    n("s1-2", 3, "eighth"),
    n("s1-3", 5, "eighth"),
    n("s1-4", 1, "eighth", { octave: 1 }),
    n("s1-5", 3, "eighth"),
    n("s1-6", 5, "eighth"),
    n("s1-7", 3, "eighth"),
  ]),

  // M2: dotted-eighth + sixteenth × 4, then quarter
  // 4×(60+30) + 120 = 480 — exercises secondary overlines; sharp and flat accidentals
  measure(2, [
    n("s2-0", 1, "eighth", { accidental: "sharp" }),
    d("s2-1", "sixteenth"),
    n("s2-2", 3, "eighth"),
    d("s2-3", "sixteenth"),
    n("s2-4", 5, "eighth", { accidental: "flat" }),
    d("s2-5", "sixteenth"),
    n("s2-6", 7, "eighth"),
    d("s2-7", "sixteenth"),
    n("s2-8", 1, "quarter"),
  ]),

  // M3: 6 eighths + quarter — all 3 articulations; octave 2/-1; natural accidental
  // 6×60 + 120 = 480 — double barline
  measure(3, [
    n("s3-0", 5, "eighth", { octave: 2, articulations: ["accent"] }),
    n("s3-1", 3, "eighth"),
    n("s3-2", 1, "eighth"),
    n("s3-3", 3, "eighth", { articulations: ["staccato"] }),
    n("s3-4", 5, "eighth", { octave: 1, accidental: "natural" }),
    n("s3-5", 6, "eighth", { octave: -1 }),
    n("s3-6", 7, "quarter", { articulations: ["fermata"] }),
  ], "double"),

  // M4: 4 quarters — 3 tied pairs; repeatClose barline
  // 4×120 = 480
  measure(4, [
    n("s4-0", 5, "quarter", { tied: true }),
    n("s4-1", 5, "quarter", { tied: true }),
    n("s4-2", 3, "quarter", { tied: true }),
    n("s4-3", 3, "quarter"),
  ], "repeatClose"),

  // M5: [q, dot_q] × 2 — musical half-note equiv × 2
  // 2×(120+120) = 480
  measure(5, [
    n("s5-0", 5, "quarter"),
    d("s5-1", "quarter"),
    n("s5-2", 3, "quarter"),
    d("s5-3", "quarter"),
  ]),

  // M6: [q, dot_q, dot_q, dot_q] — musical whole-note equiv; lyric extend on s6-1
  // 4×120 = 480
  measure(6, [
    n("s6-0", 1, "quarter"),
    d("s6-1", "quarter"),
    d("s6-2", "quarter"),
    d("s6-3", "quarter"),
  ]),

  // M7: [rest_q, rest_q, q, q] — half-rest equiv + 2 notes
  // 4×120 = 480
  measure(7, [
    r("s7-0", "quarter"),
    r("s7-1", "quarter"),
    n("s7-2", 1, "quarter"),
    n("s7-3", 3, "quarter"),
  ]),

  // M8: [rest_q × 4] — whole-rest equiv; double barline
  // 4×120 = 480
  measure(8, [
    r("s8-0", "quarter"),
    r("s8-1", "quarter"),
    r("s8-2", "quarter"),
    r("s8-3", "quarter"),
  ], "double"),

  // M9: double-dotted quarter [q + dot_e + dot_s] + more — key change to Db
  // 120+60+30 + 120+60+30+15+15+30 = 480
  measure(9, [
    n("s9-0", 1, "quarter"),
    d("s9-1", "eighth"),
    d("s9-2", "sixteenth"),
    n("s9-3", 3, "quarter"),
    n("s9-4", 5, "eighth"),
    n("s9-5", 7, "sixteenth"),
    n("s9-6", 1, "thirtysecond"),
    n("s9-7", 3, "thirtysecond"),
    n("s9-8", 1, "eighth", { octave: 1 }),
  ], "normal", { keyChange: "Db" }),

  // M10: triplet eighth on beat 3 (case a); mixed beat group [e + dot_s + s] on beat 2
  // 120 + (60+30+30) + (40+40+40) + (60+60) = 480
  measure(10, [
    n("s10-0", 1, "quarter"),
    n("s10-1", 2, "eighth"),
    d("s10-2", "sixteenth"),
    n("s10-3", 3, "sixteenth"),
    n("s10-4", 4, "eighth", { tuplet: t32("start") }),
    n("s10-5", 5, "eighth", { tuplet: t32("middle") }),
    n("s10-6", 6, "eighth", { tuplet: t32("end") }),
    n("s10-7", 7, "eighth"),
    n("s10-8", 1, "eighth", { octave: 1 }),
  ]),

  // M11: quarter-note triplet spanning 2 beats (case b) + 2 quarters
  // (80+80+80) + 120+120 = 480; LCM(120,3)=120; each tuplet q = 80 ticks
  measure(11, [
    n("s11-0", 1, "quarter", { tuplet: t32("start") }),
    n("s11-1", 3, "quarter", { tuplet: t32("middle") }),
    n("s11-2", 5, "quarter", { tuplet: t32("end") }),
    n("s11-3", 7, "quarter"),
    n("s11-4", 1, "quarter", { octave: 1 }),
  ]),

  // M12: quintuplet sixteenth on beat 4 (case c); {actual:5,normal:4}
  // 3×120 + 5×24 = 480; LCM(120,5)=120; each = 30×4/5 = 24 ticks
  measure(12, [
    n("s12-0", 1, "quarter"),
    n("s12-1", 2, "quarter"),
    n("s12-2", 3, "quarter"),
    n("s12-3", 4, "sixteenth", { tuplet: t54("start") }),
    n("s12-4", 5, "sixteenth", { tuplet: t54("middle") }),
    n("s12-5", 6, "sixteenth", { tuplet: t54("middle") }),
    n("s12-6", 7, "sixteenth", { tuplet: t54("middle") }),
    n("s12-7", 1, "sixteenth", { octave: 1, tuplet: t54("end") }),
  ]),

  // M13: septuplet eighth spanning 3 beats (case d); {actual:7,normal:6}
  // At div=840 (LCM(120,7)): 7×360 + 840 = 3360 = 4 beats
  // Each tuplet e: base=420, tick=420×6/7=360
  measure(13, [
    n("s13-0", 1, "eighth", { tuplet: t76("start") }),
    n("s13-1", 2, "eighth", { tuplet: t76("middle") }),
    n("s13-2", 3, "eighth", { tuplet: t76("middle") }),
    n("s13-3", 4, "eighth", { tuplet: t76("middle") }),
    n("s13-4", 5, "eighth", { tuplet: t76("middle") }),
    n("s13-5", 6, "eighth", { tuplet: t76("middle") }),
    n("s13-6", 7, "eighth", { tuplet: t76("end") }),
    n("s13-7", 1, "quarter"),
  ]),

  // M14: half-note triplet (case e) — only legal use of duration:"half"
  // 3×160 = 480; base=240, tick=240×2/3=160; final barline
  measure(14, [
    n("s14-0", 1, "half", { tuplet: t32("start") }),
    n("s14-1", 3, "half", { tuplet: t32("middle") }),
    n("s14-2", 5, "half", { tuplet: t32("end") }),
  ], "final"),
]

// ── Alto measures (M0–M14) ─────────────────────────────────────────────────
// Tick offsets match soprano per measure for alignment testing.

const altoMeasures: Measure[] = [
  // M0: 4 quarters — octave=-1 on lower notes
  measure(0, [
    n("a0-0", 3, "quarter", { octave: -1 }),
    n("a0-1", 5, "quarter", { octave: -1 }),
    n("a0-2", 1, "quarter"),
    n("a0-3", 6, "quarter", { octave: -1 }),
  ], "repeatOpen"),

  // M1: 8 eighths — same tick structure as soprano M1
  measure(1, [
    n("a1-0", 3, "eighth"),
    n("a1-1", 5, "eighth"),
    n("a1-2", 3, "eighth"),
    n("a1-3", 5, "eighth"),
    n("a1-4", 3, "eighth"),
    n("a1-5", 5, "eighth"),
    n("a1-6", 3, "eighth"),
    n("a1-7", 5, "eighth"),
  ]),

  // M2: dotted-eighth pattern — same tick offsets as soprano M2
  measure(2, [
    n("a2-0", 3, "eighth"),
    d("a2-1", "sixteenth"),
    n("a2-2", 5, "eighth"),
    d("a2-3", "sixteenth"),
    n("a2-4", 3, "eighth"),
    d("a2-5", "sixteenth"),
    n("a2-6", 5, "eighth"),
    d("a2-7", "sixteenth"),
    n("a2-8", 3, "quarter"),
  ]),

  // M3: 6 eighths + quarter — same tick offsets; double barline
  measure(3, [
    n("a3-0", 3, "eighth"),
    n("a3-1", 5, "eighth"),
    n("a3-2", 3, "eighth"),
    n("a3-3", 5, "eighth"),
    n("a3-4", 3, "eighth"),
    n("a3-5", 5, "eighth"),
    n("a3-6", 3, "quarter"),
  ], "double"),

  // M4: 4 quarters — repeatClose
  measure(4, [
    n("a4-0", 3, "quarter"),
    n("a4-1", 5, "quarter"),
    n("a4-2", 1, "quarter"),
    n("a4-3", 3, "quarter"),
  ], "repeatClose"),

  // M5: [q, dot_q] × 2 — same tick structure
  measure(5, [
    n("a5-0", 3, "quarter"),
    d("a5-1", "quarter"),
    n("a5-2", 1, "quarter"),
    d("a5-3", "quarter"),
  ]),

  // M6: [q, dot_q, dot_q, dot_q] — same tick structure
  measure(6, [
    n("a6-0", 5, "quarter"),
    d("a6-1", "quarter"),
    d("a6-2", "quarter"),
    d("a6-3", "quarter"),
  ]),

  // M7: half-rest + 2 notes
  measure(7, [
    r("a7-0", "quarter"),
    r("a7-1", "quarter"),
    n("a7-2", 5, "quarter"),
    n("a7-3", 3, "quarter"),
  ]),

  // M8: whole-rest equiv; double barline
  measure(8, [
    r("a8-0", "quarter"),
    r("a8-1", "quarter"),
    r("a8-2", "quarter"),
    r("a8-3", "quarter"),
  ], "double"),

  // M9: same tick offsets as soprano M9; key change to Db
  // 120+60+30+120+60+30+15+15+30 = 480
  measure(9, [
    n("a9-0", 5, "quarter"),
    d("a9-1", "eighth"),
    d("a9-2", "sixteenth"),
    n("a9-3", 1, "quarter", { octave: -1 }),
    n("a9-4", 3, "eighth"),
    n("a9-5", 5, "sixteenth"),
    n("a9-6", 3, "thirtysecond"),
    n("a9-7", 1, "thirtysecond"),
    n("a9-8", 5, "eighth"),
  ], "normal", { keyChange: "Db" }),

  // M10: same tick offsets as soprano M10
  // 120+(60+30+30)+(40+40+40)+(60+60) = 480
  measure(10, [
    n("a10-0", 3, "quarter"),
    n("a10-1", 5, "eighth"),
    d("a10-2", "sixteenth"),
    n("a10-3", 3, "sixteenth"),
    n("a10-4", 1, "eighth", { tuplet: t32("start") }),
    n("a10-5", 3, "eighth", { tuplet: t32("middle") }),
    n("a10-6", 5, "eighth", { tuplet: t32("end") }),
    n("a10-7", 3, "eighth"),
    n("a10-8", 1, "eighth"),
  ]),

  // M11: quarter triplet + 2 quarters — same tick offsets
  measure(11, [
    n("a11-0", 3, "quarter", { tuplet: t32("start") }),
    n("a11-1", 1, "quarter", { tuplet: t32("middle") }),
    n("a11-2", 3, "quarter", { tuplet: t32("end") }),
    n("a11-3", 5, "quarter"),
    n("a11-4", 3, "quarter"),
  ]),

  // M12: quintuplet sixteenth on beat 4 — same tick offsets
  measure(12, [
    n("a12-0", 5, "quarter"),
    n("a12-1", 3, "quarter"),
    n("a12-2", 1, "quarter"),
    n("a12-3", 3, "sixteenth", { tuplet: t54("start") }),
    n("a12-4", 5, "sixteenth", { tuplet: t54("middle") }),
    n("a12-5", 3, "sixteenth", { tuplet: t54("middle") }),
    n("a12-6", 1, "sixteenth", { tuplet: t54("middle") }),
    n("a12-7", 3, "sixteenth", { tuplet: t54("end") }),
  ]),

  // M13: septuplet eighth — same tick offsets as soprano M13
  measure(13, [
    n("a13-0", 3, "eighth", { tuplet: t76("start") }),
    n("a13-1", 5, "eighth", { tuplet: t76("middle") }),
    n("a13-2", 3, "eighth", { tuplet: t76("middle") }),
    n("a13-3", 5, "eighth", { tuplet: t76("middle") }),
    n("a13-4", 3, "eighth", { tuplet: t76("middle") }),
    n("a13-5", 5, "eighth", { tuplet: t76("middle") }),
    n("a13-6", 3, "eighth", { tuplet: t76("end") }),
    n("a13-7", 5, "quarter"),
  ]),

  // M14: half-note triplet — same tick offsets; final barline
  measure(14, [
    n("a14-0", 3, "half", { tuplet: t32("start") }),
    n("a14-1", 5, "half", { tuplet: t32("middle") }),
    n("a14-2", 3, "half", { tuplet: t32("end") }),
  ], "final"),
]

// ── Lyric lines ────────────────────────────────────────────────────────────

const sopranoLyrics: LyricLine[] = [
  {
    verseNumber: 1,
    syllables: {
      "s0-0": { text: "In",  connector: "hyphen" },
      "s0-1": { text: "do",  connector: "hyphen" },
      "s0-2": { text: "ne",  connector: "hyphen" },
      "s0-3": { text: "sia", connector: "none" },
      "s6-1": { text: "",    connector: "extend" },
    },
  },
]

// ── Annotations ────────────────────────────────────────────────────────────

const annotations: Annotation[] = [
  // Dynamics
  { id: "ann-p-0",   partId: "part-soprano", measureIndex: 0,  noteId: "s0-0",  type: "dynamic",   value: "p",      italic: false },
  { id: "ann-mf-5",  partId: "part-soprano", measureIndex: 5,  noteId: "s5-0",  type: "dynamic",   value: "mf",     italic: false },
  { id: "ann-f-13",  partId: "part-soprano", measureIndex: 13, noteId: "s13-0", type: "dynamic",   value: "f",      italic: false },
  // Text
  { id: "ann-unis",  partId: null,           measureIndex: 0,  noteId: null,    type: "text",      value: "unis.",  italic: false },
  { id: "ann-cresc", partId: "part-alto",    measureIndex: 7,  noteId: null,    type: "text",      value: "cresc.", italic: true  },
  { id: "ann-rit",   partId: null,           measureIndex: 14, noteId: null,    type: "text",      value: "rit.",   italic: true  },
  // Key change
  { id: "ann-key-9", partId: null,           measureIndex: 9,  noteId: null,    type: "keyChange", value: "Db",     italic: true  },
]

// ── Slurs ──────────────────────────────────────────────────────────────────

const slurs: Slur[] = [
  { id: "slur-1", partId: "part-soprano", startNoteId: "s1-0", endNoteId: "s1-7", direction: "above" },
]

// ── Demo Score ─────────────────────────────────────────────────────────────

export const DEMO_SCORE: Score = {
  id: "demo-score-001",
  version: "1.0",
  title: "Demo Score",
  subtitle: "M1 renderer feature coverage",
  composer: "This is composer",
  composerLabel: "ComposerLabel",
  lyricist: "This is lyricist",
  arranger: "This is arranger",
  footerText: "Not Angka Editor — Demo Score",
  keySignature: { type: "fourths", value: 1 },
  tonicMode: "do",
  timeSignature: { numerator: 4, denominator: 4 },
  tempo: { bpm: 72, label: "Andante" },
  parts: [
    {
      id: "part-soprano",
      name: "Soprano",
      color: "#1a1a1a",
      visible: true,
      measures: sopranoMeasures,
      lyricLines: sopranoLyrics,
      sharedLyricsWith: null,
    },
    {
      id: "part-alto",
      name: "Alto",
      color: "#1a1a1a",
      visible: true,
      measures: altoMeasures,
      lyricLines: [],
      sharedLyricsWith: null,
    },
  ],
  layoutMode: "onePerRow",
  measuresPerRow: 4,
  lineBreaks: [4],
  slurs,
  annotations,
  displaySettings: DEFAULT_DISPLAY_SETTINGS,
  createdAt: "2026-05-08T00:00:00.000Z",
  updatedAt: "2026-05-08T00:00:00.000Z",
}
