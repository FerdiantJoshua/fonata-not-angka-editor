import type { Score, Note, Measure, MeasureProperty, LyricLine, Annotation, Slur, ChordSymbol } from "./types"
import { CURRENT_VERSION, DEFAULT_DISPLAY_SETTINGS } from "./constants"
import { CHORD_TICKS_PER_QUARTER } from "./accessors/ticks"

// ─────────────────────────────────────────────────────────────────────────────
// DEMO SCORE — feature-coverage fixtures (M0-M20) + "Bagimu Negeri" (appended M21-M30).
// Mirrors sample/demo-score-sample.json — keep both in sync when editing either.
//
// Deliberate invalid-measure fixtures:
//   - Soprano M15 is under-full (3 beats in 4/4) → orange flag, Soprano only
//   - Alto    M16 is over-full  (5 beats in 4/4) → orange flag, Alto only
//   - M17 changes meter to 3/4 (valid, must NOT flag); M18 reverts to 4/4
// ─────────────────────────────────────────────────────────────────────────────

type Pos = "start" | "middle" | "end"

function n(
  id: string,
  degree: 1 | 2 | 3 | 4 | 5 | 6 | 7,
  dur: Note["duration"],
  opts: Partial<Pick<Note, "octave" | "accidental" | "voice" | "tuplet" | "tied" | "articulations" | "divisi">> = {},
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
    ...(opts.divisi ? { divisi: opts.divisi } : {}),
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

function measure(notes: Note[]): Measure {
  return { notes }
}

function measureProperty(
  barlineEnd: MeasureProperty["barlineEnd"] = "normal",
  opts: Partial<Pick<MeasureProperty, "timeSignatureChange" | "keyChange" | "collapsed" | "collapseGroupSize" | "repeatStart" | "repeatEnd" | "repetitionCount" | "partialLength">> = {},
): MeasureProperty {
  return {
    barlineEnd,
    timeSignatureChange: opts.timeSignatureChange ?? null,
    keyChange: opts.keyChange ?? null,
    collapsed: opts.collapsed ?? false,
    collapseGroupSize: opts.collapseGroupSize ?? null,
    repeatStart: opts.repeatStart ?? false,
    repeatEnd: opts.repeatEnd ?? false,
    repetitionCount: opts.repetitionCount ?? null,
    partialLength: opts.partialLength ?? null,
  }
}

// Score-wide, one entry per measure index (0-30) — replaces the per-part `opts` that used
// to be passed identically into all four parts' measure() calls.
const demoMeasureProperties: MeasureProperty[] = [
  measureProperty("normal", { repeatStart: true }),                                                           // M0 — repeat opens at its left edge
  measureProperty(),                                                                                          // M1
  measureProperty(),                                                                                          // M2
  measureProperty("double"),                                                                                  // M3
  measureProperty("normal", { repeatEnd: true, repetitionCount: 3 }),                                         // M4 — repeat closes here, played 3x
  measureProperty(),                                                                                          // M5
  measureProperty("normal", { keyChange: { key: "D", tonicMode: "do" } }),                                    // M6
  measureProperty(),                                                                                          // M7
  measureProperty("double"),                                                                                  // M8
  measureProperty(),                                                                                          // M9
  measureProperty("normal", { keyChange: { key: "Db", tonicMode: "do" } }),                                   // M10
  measureProperty(),                                                                                          // M11
  measureProperty(),                                                                                          // M12
  measureProperty(),                                                                                          // M13
  measureProperty(),                                                                                          // M14
  measureProperty(),                                                                                          // M15
  measureProperty(),                                                                                          // M16
  measureProperty("normal", { timeSignatureChange: { numerator: 3, denominator: 4 } }),                       // M17
  measureProperty("normal", { timeSignatureChange: { numerator: 4, denominator: 4 }, keyChange: { key: "C", tonicMode: "do" } }), // M18
  measureProperty(),                                                                                          // M19
  measureProperty("double"),                                                                                  // M20
  measureProperty(),                                                                                          // M21
  measureProperty(),                                                                                          // M22
  measureProperty(),                                                                                          // M23
  measureProperty(),                                                                                          // M24
  measureProperty(),                                                                                          // M25
  measureProperty(),                                                                                          // M26
  measureProperty(),                                                                                          // M27
  measureProperty(),                                                                                          // M28
  measureProperty(),                                                                                          // M29
  measureProperty("final"),                                                                                   // M30
]

// ── Soprano measures ─────────────────────────────────────────────────────

const sopranoMeasures: Measure[] = [
  // M0 — repeatStart
  measure( [
    n("s0-0", 1, "quarter"),
    n("s0-1", 3, "quarter"),
    n("s0-2", 5, "quarter"),
    n("s0-3", 1, "quarter", { octave: 1 }),
  ]),

  // M1
  measure( [
    n("s1-0", 5, "eighth"),
    n("s1-1", 1, "eighth", { octave: 1, divisi: [{ degree: 3, octave: 1, accidental: null }] }),   // 2-line divisi
    n("s1-2", 3, "eighth"),
    // 3-line divisi, beamed with an unsplit note; line 2's octave dot sits between lines 1 and 2
    n("s1-3", 5, "eighth", { divisi: [{ degree: 3, octave: 1, accidental: null }, { degree: 1, octave: 0, accidental: null }] }),
    n("s1-4", 1, "eighth", { octave: 1 }),
    n("s1-5", 3, "eighth"),
    n("s1-6", 5, "eighth"),
    n("s1-7", 3, "eighth"),
  ]),

  // M2
  measure( [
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

  // M3 — double barline
  measure( [
    n("s3-0", 5, "eighth", { octave: 2, articulations: ["accent"] }),
    n("s3-1", 3, "eighth"),
    n("s3-2", 1, "eighth"),
    n("s3-3", 3, "eighth", { articulations: ["staccato"] }),
    n("s3-4", 5, "eighth", { octave: 1, accidental: "natural" }),
    n("s3-5", 6, "eighth", { octave: -1 }),
    n("s3-6", 7, "quarter", { articulations: ["fermata"] }),
  ]),

  // M4 — repeatEnd, repetitionCount 3
  measure( [
    n("s4-0", 5, "quarter", { tied: true }),
    n("s4-1", 5, "quarter", { tied: true }),
    n("s4-2", 3, "quarter", { tied: true }),
    n("s4-3", 3, "quarter"),
  ]),

  // M5
  measure( [
    n("s5-0", 5, "quarter"),
    d("s5-1", "quarter"),
    n("s5-2", 3, "quarter"),
    d("s5-3", "quarter"),
  ]),

  // M6 — key change to D
  measure( [
    n("s6-0", 1, "quarter"),
    d("s6-1", "quarter"),
    d("s6-2", "quarter"),
    d("s6-3", "quarter"),
  ]),

  // M7
  measure( [
    r("s7-0", "quarter"),
    r("s7-1", "quarter"),
    n("s7-2", 1, "quarter"),
    n("s7-3", 3, "quarter"),
  ]),

  // M8 — double barline
  measure( [
    r("s8-0", "quarter"),
    r("s8-1", "quarter"),
    r("s8-2", "quarter"),
    r("s8-3", "quarter"),
  ]),

  // M9
  measure( [
    n("s9-0", 1, "quarter"),
    d("s9-1", "eighth"),
    d("s9-2", "sixteenth"),
    n("s9-3", 3, "quarter"),
    n("s9-4", 5, "eighth"),
    n("s9-5", 7, "sixteenth"),
    n("s9-6", 1, "thirtysecond"),
    n("s9-7", 3, "thirtysecond"),
    n("s9-8", 1, "sixteenth", { octave: 1 }),
  ]),

  // M10 — key change to Db
  measure( [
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

  // M11
  measure( [
    n("s11-0", 1, "quarter", { tuplet: t32("start") }),
    n("s11-1", 3, "quarter", { tuplet: t32("middle") }),
    n("s11-2", 5, "quarter", { tuplet: t32("end") }),
    n("s11-3", 7, "quarter"),
    n("s11-4", 1, "quarter", { octave: 1 }),
  ]),

  // M12
  measure( [
    n("s12-0", 1, "quarter"),
    n("s12-1", 2, "quarter"),
    n("s12-2", 3, "quarter"),
    n("s12-3", 4, "sixteenth", { tuplet: t54("start") }),
    n("s12-4", 5, "sixteenth", { tuplet: t54("middle") }),
    n("s12-5", 6, "sixteenth", { tuplet: t54("middle") }),
    n("s12-6", 7, "sixteenth", { tuplet: t54("middle") }),
    n("s12-7", 1, "sixteenth", { octave: 1, tuplet: t54("end") }),
  ]),

  // M13
  measure( [
    n("s13-0", 1, "eighth", { tuplet: t76("start") }),
    n("s13-1", 2, "eighth", { tuplet: t76("middle") }),
    n("s13-2", 3, "eighth", { tuplet: t76("middle") }),
    n("s13-3", 4, "eighth", { tuplet: t76("middle") }),
    n("s13-4", 5, "eighth", { tuplet: t76("middle") }),
    n("s13-5", 6, "eighth", { tuplet: t76("middle") }),
    n("s13-6", 7, "eighth", { tuplet: t76("end") }),
    n("s13-7", 1, "quarter"),
  ]),

  // M14
  measure( [
    n("s14-0", 1, "half", { tuplet: t32("start") }),
    n("s14-1", 3, "half", { tuplet: t32("middle") }),
    n("s14-2", 5, "half", { tuplet: t32("end") }),
  ]),

  // M15 — under-full on purpose (3/4 beats), triggers the invalid-measure flag
  measure( [
    r("nmqnkao711", "quarter"),
    r("nmqnkao712", "quarter"),
    r("nmqnkao713", "quarter"),
  ]),

  // M16
  measure( [
    r("nmqnkaoly9", "quarter"),
    r("nmqnkaolya", "quarter"),
    r("nmqnkaolyb", "quarter"),
    r("nmqnkaolyc", "quarter"),
  ]),

  // M17 — time signature change to 3/4
  measure( [
    n("mmqnkaw911", 1, "quarter"),
    n("mmqnkawak2", 2, "quarter"),
    n("mmqnkawcn3", 3, "quarter"),
  ]),

  // M18 — key change to C; time signature change to 4/4
  measure( [
    r("nmqnkaqf1p", "quarter"),
    r("nmqnkaqf1q", "quarter"),
    r("nmqnkaqf1r", "quarter"),
    r("nmqnkaqf1s", "quarter"),
  ]),

  // M19
  measure( [
    r("nmqnkaqjgx", "quarter"),
    r("nmqnkaqjgy", "quarter"),
    r("nmqnkaqjgz", "quarter"),
    r("nmqnkaqjg10", "quarter"),
  ]),

  // M20 — double barline
  measure( [
    r("nmqnlj10g1d", "quarter"),
    r("nmqnlj10g1e", "quarter"),
    r("nmqnlj10g1f", "quarter"),
    r("nmqnlj10g1g", "quarter"),
  ]),

  // M21 — Bagimu Negeri section begins (appended, measures 21-30)
  measure( [
    r("nmqgfg9lr3l", "quarter"),
    r("nmqgfg9lr3m", "quarter"),
    r("nmqgfg9lr3n", "quarter"),
    r("nmqgfg9lr3o", "quarter"),
  ]),

  // M22
  measure( [
    r("nmqgfi6dd75", "quarter"),
    r("nmqgfi6dd76", "quarter"),
    r("nmqgfi6dd77", "quarter"),
    r("nmqgfi6dd78", "quarter"),
  ]),

  // M23
  measure( [
    n("mmqgfmn5y30", 5, "quarter", { accidental: "sharp" }),
    n("mmqgfh2mi6", 1, "eighth", { octave: 1 }),
    d("mmqgfh7028", "sixteenth"),
    n("mmqgfh7x8a", 6, "sixteenth"),
    n("mmqgfhbj6b", 5, "quarter"),
    n("mmqgfhc84c", 3, "quarter"),
  ]),

  // M24
  measure( [
    n("mmqgfhgwjd", 5, "eighth"),
    d("mmqgfhl8ai", "sixteenth"),
    n("mmqgfho91l", 5, "sixteenth"),
    n("mmqgfhsjim", 1, "eighth"),
    d("mmqgfhuh2o", "sixteenth"),
    n("mmqgfhv3tq", 2, "sixteenth"),
    n("mmqgfhytsr", 3, "quarter", { octave: 1 }),
    d("mmqgfi04rs", "quarter"),
  ]),

  // M25
  measure( [
    n("mmqgfic9tt", 4, "quarter", { octave: 1 }),
    n("mmqgfiezzu", 5, "eighth", { octave: 1 }),
    d("mmqgfigmow", "sixteenth"),
    n("mmqgfii4xy", 5, "sixteenth", { octave: 1 }),
    n("mmqgfixnoz", 3, "quarter", { octave: 1 }),
    n("mmqgfiyir10", 1, "quarter", { octave: 1 }),
  ]),

  // M26
  measure( [
    n("mmqgfj4ft12", 1, "eighth", { octave: 1 }),
    d("mmqgfj6kw14", "sixteenth"),
    n("mmqgfj6ts16", 1, "sixteenth", { octave: 1 }),
    n("mmqgfja7x17", 2, "eighth", { octave: 1 }),
    d("mmqgfjcra19", "sixteenth"),
    n("mmqgfjdn71b", 3, "sixteenth", { octave: 1 }),
    n("mmqgfjg871f", 2, "quarter", { octave: 1 }),
    d("mmqgfjg871g", "quarter"),
  ]),

  // M27
  measure( [
    n("mmqgfjn0f1k", 5, "quarter"),
    n("mmqgfk1vs1n", 1, "eighth", { octave: 1 }),
    d("mmqgfk4i11p", "sixteenth"),
    n("mmqgfk5z01s", 6, "sixteenth"),
    n("mmqgfk8ob1t", 5, "quarter"),
    n("mmqgfkcle1u", 3, "quarter"),
  ]),

  // M28
  measure( [
    n("mmqgfkhew1v", 5, "eighth"),
    d("mmqgfkjgk1x", "sixteenth"),
    n("mmqgfkkmi1z", 5, "sixteenth"),
    n("mmqgfkmio20", 1, "eighth", { octave: 1 }),
    d("mmqgfko5e22", "sixteenth"),
    n("mmqgfkpws24", 2, "sixteenth", { octave: 1 }),
    n("mmqgfkrlf28", 3, "quarter", { octave: 1 }),
    d("mmqgfkrlf29", "quarter"),
  ]),

  // M29
  measure( [
    n("mmqgflarg2m", 4, "quarter", { octave: 1 }),
    n("mmqgfl0a92f", 5, "eighth", { octave: 1 }),
    d("mmqgfl1ey2h", "sixteenth"),
    n("mmqgfldhe2n", 5, "sixteenth", { octave: 1 }),
    n("mmqgflfg02o", 3, "quarter", { octave: 1 }),
    n("mmqgflfuj2p", 1, "quarter", { octave: 1 }),
  ]),

  // M30 — final barline
  measure( [
    r("mmqgfllmo2q", "sixteenth"),
    n("mmqgflmax2t", 2, "sixteenth", { octave: 1 }),
    n("mmqgflmft2v", 3, "sixteenth", { octave: 1 }),
    n("mmqgflmtm2w", 4, "sixteenth", { octave: 1 }),
    n("mmqgfloox2x", 3, "quarter", { octave: 1 }),
    n("mmqgfloyp2y", 2, "quarter", { octave: 1 }),
    n("mmqgflpc42z", 1, "quarter", { octave: 1 }),
  ]),
]

// ── Alto measures ─────────────────────────────────────────────────────

const altoMeasures: Measure[] = [
  // M0 — repeatStart
  measure( [
    n("a0-0", 3, "quarter", { octave: -1 }),
    n("a0-1", 5, "quarter", { octave: -1 }),
    n("a0-2", 1, "quarter"),
    n("a0-3", 6, "quarter", { octave: -1 }),
  ]),

  // M1
  measure( [
    n("a1-0", 3, "eighth"),
    n("a1-1", 5, "eighth"),
    n("a1-2", 3, "eighth", { accidental: "sharp" }),
    n("a1-3", 5, "eighth"),
    n("a1-4", 3, "eighth"),
    n("a1-5", 5, "eighth"),
    n("a1-6", 3, "eighth"),
    n("a1-7", 5, "eighth"),
  ]),

  // M2
  measure( [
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

  // M3 — double barline
  measure( [
    n("a3-0", 3, "eighth"),
    n("a3-1", 5, "eighth"),
    n("a3-2", 3, "eighth"),
    n("a3-3", 5, "eighth"),
    n("a3-4", 3, "eighth"),
    n("a3-5", 5, "eighth"),
    n("a3-6", 3, "quarter"),
  ]),

  // M4 — repeatEnd, repetitionCount 3
  measure( [
    n("a4-0", 3, "quarter"),
    n("a4-1", 5, "quarter"),
    n("a4-2", 1, "quarter"),
    n("a4-3", 3, "quarter"),
  ]),

  // M5
  measure( [
    n("a5-0", 3, "quarter"),
    d("a5-1", "quarter"),
    n("a5-2", 1, "quarter"),
    d("a5-3", "quarter"),
  ]),

  // M6 — key change to D
  measure( [
    n("a6-0", 5, "quarter"),
    d("a6-1", "quarter"),
    d("a6-2", "quarter"),
    d("a6-3", "quarter"),
  ]),

  // M7
  measure( [
    r("a7-0", "quarter"),
    r("a7-1", "quarter"),
    n("a7-2", 5, "quarter"),
    n("a7-3", 3, "quarter"),
  ]),

  // M8 — double barline
  measure( [
    r("a8-0", "quarter"),
    r("a8-1", "quarter"),
    r("a8-2", "quarter"),
    r("a8-3", "quarter"),
  ]),

  // M9
  measure( [
    n("a9-0", 5, "quarter"),
    d("a9-1", "eighth"),
    d("a9-2", "sixteenth"),
    n("a9-3", 1, "quarter", { octave: -1 }),
    n("a9-4", 3, "eighth"),
    n("a9-5", 5, "sixteenth"),
    n("a9-6", 3, "thirtysecond"),
    n("a9-7", 1, "thirtysecond"),
    n("a9-8", 5, "sixteenth"),
  ]),

  // M10 — key change to Db
  measure( [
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

  // M11
  measure( [
    n("a11-0", 3, "quarter", { tuplet: t32("start") }),
    n("a11-1", 1, "quarter", { tuplet: t32("middle") }),
    n("a11-2", 3, "quarter", { tuplet: t32("end") }),
    n("a11-3", 5, "quarter"),
    n("a11-4", 3, "quarter"),
  ]),

  // M12
  measure( [
    n("a12-0", 5, "quarter"),
    n("a12-1", 3, "quarter"),
    n("a12-2", 1, "quarter"),
    n("a12-3", 3, "sixteenth", { tuplet: t54("start") }),
    n("a12-4", 5, "sixteenth", { tuplet: t54("middle") }),
    n("a12-5", 3, "sixteenth", { tuplet: t54("middle") }),
    n("a12-6", 1, "sixteenth", { tuplet: t54("middle") }),
    n("a12-7", 3, "sixteenth", { tuplet: t54("end") }),
  ]),

  // M13
  measure( [
    n("a13-0", 3, "eighth", { tuplet: t76("start") }),
    n("a13-1", 5, "eighth", { tuplet: t76("middle") }),
    n("a13-2", 3, "eighth", { tuplet: t76("middle") }),
    n("a13-3", 5, "eighth", { tuplet: t76("middle") }),
    n("a13-4", 3, "eighth", { tuplet: t76("middle") }),
    n("a13-5", 5, "eighth", { tuplet: t76("middle") }),
    n("a13-6", 3, "eighth", { tuplet: t76("end") }),
    n("a13-7", 5, "quarter"),
  ]),

  // M14
  measure( [
    n("a14-0", 3, "half", { tuplet: t32("start") }),
    n("a14-1", 5, "half", { tuplet: t32("middle") }),
    n("a14-2", 3, "half", { tuplet: t32("end") }),
  ]),

  // M15
  measure( [
    r("nmqnkao715", "quarter"),
    r("nmqnkao716", "quarter"),
    r("nmqnkao717", "quarter"),
    r("nmqnkao718", "quarter"),
  ]),

  // M16 — over-full on purpose (5/4 beats), triggers the invalid-measure flag
  measure( [
    r("nmqnkaolyd", "quarter"),
    r("nmqnkaolye", "quarter"),
    r("nmqnkaolyf", "quarter"),
    r("nmqnkaolyg", "quarter"),
    r("a16-extra", "quarter"),
  ]),

  // M17 — time signature change to 3/4
  measure( [
    r("nmqnkaoz1l", "quarter"),
    r("nmqnkaoz1m", "quarter"),
    r("nmqnkaoz1n", "quarter"),
  ]),

  // M18 — key change to C; time signature change to 4/4
  measure( [
    r("nmqnkaqf1t", "quarter"),
    r("nmqnkaqf1u", "quarter"),
    r("nmqnkaqf1v", "quarter"),
    r("nmqnkaqf1w", "quarter"),
  ]),

  // M19
  measure( [
    r("nmqnkaqjg11", "quarter"),
    r("nmqnkaqjg12", "quarter"),
    r("nmqnkaqjg13", "quarter"),
    r("nmqnkaqjg14", "quarter"),
  ]),

  // M20 — double barline
  measure( [
    r("nmqnlj10g1h", "quarter"),
    r("nmqnlj10g1i", "quarter"),
    r("nmqnlj10g1j", "quarter"),
    r("nmqnlj10g1k", "quarter"),
  ]),

  // M21 — Bagimu Negeri section begins (appended, measures 21-30)
  measure( [
    r("nmqgfg9lr4h", "quarter"),
    r("nmqgfg9lr4i", "quarter"),
    r("nmqgfg9lr4j", "quarter"),
    r("nmqgfg9lr4k", "quarter"),
  ]),

  // M22
  measure( [
    r("nmqgfi6dd79", "quarter"),
    r("nmqgfi6dd7a", "quarter"),
    r("nmqgfi6dd7b", "quarter"),
    r("nmqgfi6dd7c", "quarter"),
  ]),

  // M23
  measure( [
    n("mmqgfmv8g31", 1, "quarter", { accidental: "flat" }),
    n("mmqgfrkma36", 5, "eighth"),
    n("mmqgfrleg38", 5, "eighth"),
    n("mmqgfn2kr34", 1, "quarter"),
    r("nmqgfg9lr4o", "quarter"),
  ]),

  // M24
  measure( [
    r("nmqgfg9lr4p", "quarter"),
    r("nmqgfg9lr4q", "quarter"),
    r("nmqgfg9lr4r", "quarter"),
    r("nmqgfg9lr4s", "quarter"),
  ]),

  // M25
  measure( [
    r("nmqgfg9lr4t", "quarter"),
    r("nmqgfg9lr4u", "quarter"),
    r("nmqgfg9lr4v", "quarter"),
    r("nmqgfg9lr4w", "quarter"),
  ]),

  // M26
  measure( [
    r("nmqgfg9lr4x", "quarter"),
    r("nmqgfg9lr4y", "quarter"),
    r("nmqgfg9lr4z", "quarter"),
    r("nmqgfg9lr50", "quarter"),
  ]),

  // M27
  measure( [
    r("nmqgfg9lr51", "quarter"),
    r("nmqgfg9lr52", "quarter"),
    r("nmqgfg9lr53", "quarter"),
    r("nmqgfg9lr54", "quarter"),
  ]),

  // M28
  measure( [
    r("nmqgfg9lr55", "quarter"),
    r("nmqgfg9lr56", "quarter"),
    r("nmqgfg9lr57", "quarter"),
    r("nmqgfg9lr58", "quarter"),
  ]),

  // M29
  measure( [
    r("nmqgfg9lr59", "quarter"),
    r("nmqgfg9lr5a", "quarter"),
    r("nmqgfg9lr5b", "quarter"),
    r("nmqgfg9lr5c", "quarter"),
  ]),

  // M30 — final barline
  measure( [
    r("nmqgfkt6m7p", "quarter"),
    r("nmqgfkt6m7q", "quarter"),
    r("nmqgfkt6m7r", "quarter"),
    r("nmqgfkt6m7s", "quarter"),
  ]),
]

// ── Tenor measures ─────────────────────────────────────────────────────

const tenorMeasures: Measure[] = [
  // M0 — repeatStart
  measure( [
    r("t0-r0", "quarter"),
    r("t0-r1", "quarter"),
    r("t0-r2", "quarter"),
    r("t0-r3", "quarter"),
  ]),

  // M1
  measure( [
    r("t1-r0", "quarter"),
    r("t1-r1", "quarter"),
    r("t1-r2", "quarter"),
    r("t1-r3", "quarter"),
  ]),

  // M2
  measure( [
    r("t2-r0", "quarter"),
    r("t2-r1", "quarter"),
    r("t2-r2", "quarter"),
    r("t2-r3", "quarter"),
  ]),

  // M3 — double barline
  measure( [
    r("t3-r0", "quarter"),
    r("t3-r1", "quarter"),
    r("t3-r2", "quarter"),
    r("t3-r3", "quarter"),
  ]),

  // M4 — repeatEnd, repetitionCount 3
  measure( [
    r("t4-r0", "quarter"),
    r("t4-r1", "quarter"),
    r("t4-r2", "quarter"),
    r("t4-r3", "quarter"),
  ]),

  // M5
  measure( [
    r("t5-r0", "quarter"),
    r("t5-r1", "quarter"),
    r("t5-r2", "quarter"),
    r("t5-r3", "quarter"),
  ]),

  // M6 — key change to D
  measure( [
    r("t6-r0", "quarter"),
    r("t6-r1", "quarter"),
    r("t6-r2", "quarter"),
    r("t6-r3", "quarter"),
  ]),

  // M7
  measure( [
    r("t7-r0", "quarter"),
    r("t7-r1", "quarter"),
    r("t7-r2", "quarter"),
    r("t7-r3", "quarter"),
  ]),

  // M8 — double barline
  measure( [
    r("t8-r0", "quarter"),
    r("t8-r1", "quarter"),
    r("t8-r2", "quarter"),
    r("t8-r3", "quarter"),
  ]),

  // M9
  measure( [
    r("t9-r0", "quarter"),
    r("t9-r1", "quarter"),
    r("t9-r2", "quarter"),
    r("t9-r3", "quarter"),
  ]),

  // M10 — key change to Db
  measure( [
    r("t10-r0", "quarter"),
    r("t10-r1", "quarter"),
    r("t10-r2", "quarter"),
    r("t10-r3", "quarter"),
  ]),

  // M11
  measure( [
    r("t11-r0", "quarter"),
    r("t11-r1", "quarter"),
    r("t11-r2", "quarter"),
    r("t11-r3", "quarter"),
  ]),

  // M12
  measure( [
    r("t12-r0", "quarter"),
    r("t12-r1", "quarter"),
    r("t12-r2", "quarter"),
    r("t12-r3", "quarter"),
  ]),

  // M13
  measure( [
    r("t13-r0", "quarter"),
    r("t13-r1", "quarter"),
    r("t13-r2", "quarter"),
    r("t13-r3", "quarter"),
  ]),

  // M14
  measure( [
    r("t14-r0", "quarter"),
    r("t14-r1", "quarter"),
    r("t14-r2", "quarter"),
    r("t14-r3", "quarter"),
  ]),

  // M15
  measure( [
    r("t15-r0", "quarter"),
    r("t15-r1", "quarter"),
    r("t15-r2", "quarter"),
    r("t15-r3", "quarter"),
  ]),

  // M16
  measure( [
    r("t16-r0", "quarter"),
    r("t16-r1", "quarter"),
    r("t16-r2", "quarter"),
    r("t16-r3", "quarter"),
  ]),

  // M17 — time signature change to 3/4
  measure( [
    r("t17-r0", "quarter"),
    r("t17-r1", "quarter"),
    r("t17-r2", "quarter"),
  ]),

  // M18 — key change to C; time signature change to 4/4
  measure( [
    r("t18-r0", "quarter"),
    r("t18-r1", "quarter"),
    r("t18-r2", "quarter"),
    r("t18-r3", "quarter"),
  ]),

  // M19
  measure( [
    r("t19-r0", "quarter"),
    r("t19-r1", "quarter"),
    r("t19-r2", "quarter"),
    r("t19-r3", "quarter"),
  ]),

  // M20 — double barline
  measure( [
    r("t20-r0", "quarter"),
    r("t20-r1", "quarter"),
    r("t20-r2", "quarter"),
    r("t20-r3", "quarter"),
  ]),

  // M21 — Bagimu Negeri section begins (appended, measures 21-30)
  measure( [
    r("nmqgfg9lr5d", "quarter"),
    r("nmqgfg9lr5e", "quarter"),
    r("nmqgfg9lr5f", "quarter"),
    r("nmqgfg9lr5g", "quarter"),
  ]),

  // M22
  measure( [
    r("nmqgfi6dd7d", "quarter"),
    r("nmqgfi6dd7e", "quarter"),
    r("nmqgfi6dd7f", "quarter"),
    r("nmqgfi6dd7g", "quarter"),
  ]),

  // M23
  measure( [
    r("nmqgfg9lr5h", "quarter"),
    r("nmqgfg9lr5i", "quarter"),
    r("nmqgfg9lr5j", "quarter"),
    r("nmqgfg9lr5k", "quarter"),
  ]),

  // M24
  measure( [
    r("nmqgfg9lr5l", "quarter"),
    r("nmqgfg9lr5m", "quarter"),
    r("nmqgfg9lr5n", "quarter"),
    r("nmqgfg9lr5o", "quarter"),
  ]),

  // M25
  measure( [
    r("nmqgfg9lr5p", "quarter"),
    r("nmqgfg9lr5q", "quarter"),
    r("nmqgfg9lr5r", "quarter"),
    r("nmqgfg9lr5s", "quarter"),
  ]),

  // M26
  measure( [
    r("nmqgfg9lr5t", "quarter"),
    r("nmqgfg9lr5u", "quarter"),
    r("nmqgfg9lr5v", "quarter"),
    r("nmqgfg9lr5w", "quarter"),
  ]),

  // M27
  measure( [
    r("nmqgfg9lr5x", "quarter"),
    r("nmqgfg9lr5y", "quarter"),
    r("nmqgfg9lr5z", "quarter"),
    r("nmqgfg9lr60", "quarter"),
  ]),

  // M28
  measure( [
    r("nmqgfg9lr61", "quarter"),
    r("nmqgfg9lr62", "quarter"),
    r("nmqgfg9lr63", "quarter"),
    r("nmqgfg9lr64", "quarter"),
  ]),

  // M29
  measure( [
    r("nmqgfg9lr65", "quarter"),
    r("nmqgfg9lr66", "quarter"),
    r("nmqgfg9lr67", "quarter"),
    r("nmqgfg9lr68", "quarter"),
  ]),

  // M30 — final barline
  measure( [
    r("nmqgfkt6m7t", "quarter"),
    r("nmqgfkt6m7u", "quarter"),
    r("nmqgfkt6m7v", "quarter"),
    r("nmqgfkt6m7w", "quarter"),
  ]),
]

// ── Bass measures ─────────────────────────────────────────────────────

const bassMeasures: Measure[] = [
  // M0 — repeatStart
  measure( [
    r("b0-r0", "quarter"),
    r("b0-r1", "quarter"),
    r("b0-r2", "quarter"),
    r("b0-r3", "quarter"),
  ]),

  // M1
  measure( [
    r("b1-r0", "quarter"),
    r("b1-r1", "quarter"),
    r("b1-r2", "quarter"),
    r("b1-r3", "quarter"),
  ]),

  // M2
  measure( [
    r("b2-r0", "quarter"),
    r("b2-r1", "quarter"),
    r("b2-r2", "quarter"),
    r("b2-r3", "quarter"),
  ]),

  // M3 — double barline
  measure( [
    r("b3-r0", "quarter"),
    r("b3-r1", "quarter"),
    r("b3-r2", "quarter"),
    r("b3-r3", "quarter"),
  ]),

  // M4 — repeatEnd, repetitionCount 3
  measure( [
    r("b4-r0", "quarter"),
    r("b4-r1", "quarter"),
    r("b4-r2", "quarter"),
    r("b4-r3", "quarter"),
  ]),

  // M5
  measure( [
    r("b5-r0", "quarter"),
    r("b5-r1", "quarter"),
    r("b5-r2", "quarter"),
    r("b5-r3", "quarter"),
  ]),

  // M6 — key change to D
  measure( [
    r("b6-r0", "quarter"),
    r("b6-r1", "quarter"),
    r("b6-r2", "quarter"),
    r("b6-r3", "quarter"),
  ]),

  // M7
  measure( [
    r("b7-r0", "quarter"),
    r("b7-r1", "quarter"),
    r("b7-r2", "quarter"),
    r("b7-r3", "quarter"),
  ]),

  // M8 — double barline
  measure( [
    r("b8-r0", "quarter"),
    r("b8-r1", "quarter"),
    r("b8-r2", "quarter"),
    r("b8-r3", "quarter"),
  ]),

  // M9
  measure( [
    r("b9-r0", "quarter"),
    r("b9-r1", "quarter"),
    r("b9-r2", "quarter"),
    r("b9-r3", "quarter"),
  ]),

  // M10 — key change to Db
  measure( [
    r("b10-r0", "quarter"),
    r("b10-r1", "quarter"),
    r("b10-r2", "quarter"),
    r("b10-r3", "quarter"),
  ]),

  // M11
  measure( [
    r("b11-r0", "quarter"),
    r("b11-r1", "quarter"),
    r("b11-r2", "quarter"),
    r("b11-r3", "quarter"),
  ]),

  // M12
  measure( [
    r("b12-r0", "quarter"),
    r("b12-r1", "quarter"),
    r("b12-r2", "quarter"),
    r("b12-r3", "quarter"),
  ]),

  // M13
  measure( [
    r("b13-r0", "quarter"),
    r("b13-r1", "quarter"),
    r("b13-r2", "quarter"),
    r("b13-r3", "quarter"),
  ]),

  // M14
  measure( [
    r("b14-r0", "quarter"),
    r("b14-r1", "quarter"),
    r("b14-r2", "quarter"),
    r("b14-r3", "quarter"),
  ]),

  // M15
  measure( [
    r("b15-r0", "quarter"),
    r("b15-r1", "quarter"),
    r("b15-r2", "quarter"),
    r("b15-r3", "quarter"),
  ]),

  // M16
  measure( [
    r("b16-r0", "quarter"),
    r("b16-r1", "quarter"),
    r("b16-r2", "quarter"),
    r("b16-r3", "quarter"),
  ]),

  // M17 — time signature change to 3/4
  measure( [
    r("b17-r0", "quarter"),
    r("b17-r1", "quarter"),
    r("b17-r2", "quarter"),
  ]),

  // M18 — key change to C; time signature change to 4/4
  measure( [
    r("b18-r0", "quarter"),
    r("b18-r1", "quarter"),
    r("b18-r2", "quarter"),
    r("b18-r3", "quarter"),
  ]),

  // M19
  measure( [
    r("b19-r0", "quarter"),
    r("b19-r1", "quarter"),
    r("b19-r2", "quarter"),
    r("b19-r3", "quarter"),
  ]),

  // M20 — double barline
  measure( [
    r("b20-r0", "quarter"),
    r("b20-r1", "quarter"),
    r("b20-r2", "quarter"),
    r("b20-r3", "quarter"),
  ]),

  // M21 — Bagimu Negeri section begins (appended, measures 21-30)
  measure( [
    r("nmqgfg9lr69", "quarter"),
    r("nmqgfg9lr6a", "quarter"),
    r("nmqgfg9lr6b", "quarter"),
    r("nmqgfg9lr6c", "quarter"),
  ]),

  // M22
  measure( [
    r("nmqgfi6dd7h", "quarter"),
    r("nmqgfi6dd7i", "quarter"),
    r("nmqgfi6dd7j", "quarter"),
    r("nmqgfi6dd7k", "quarter"),
  ]),

  // M23
  measure( [
    r("nmqgfg9lr6d", "quarter"),
    r("nmqgfg9lr6e", "quarter"),
    r("nmqgfg9lr6f", "quarter"),
    r("nmqgfg9lr6g", "quarter"),
  ]),

  // M24
  measure( [
    r("nmqgfg9lr6h", "quarter"),
    r("nmqgfg9lr6i", "quarter"),
    r("nmqgfg9lr6j", "quarter"),
    r("nmqgfg9lr6k", "quarter"),
  ]),

  // M25
  measure( [
    r("nmqgfg9lr6l", "quarter"),
    r("nmqgfg9lr6m", "quarter"),
    r("nmqgfg9lr6n", "quarter"),
    r("nmqgfg9lr6o", "quarter"),
  ]),

  // M26
  measure( [
    r("nmqgfg9lr6p", "quarter"),
    r("nmqgfg9lr6q", "quarter"),
    r("nmqgfg9lr6r", "quarter"),
    r("nmqgfg9lr6s", "quarter"),
  ]),

  // M27
  measure( [
    r("nmqgfg9lr6t", "quarter"),
    r("nmqgfg9lr6u", "quarter"),
    r("nmqgfg9lr6v", "quarter"),
    r("nmqgfg9lr6w", "quarter"),
  ]),

  // M28
  measure( [
    r("nmqgfg9lr6x", "quarter"),
    r("nmqgfg9lr6y", "quarter"),
    r("nmqgfg9lr6z", "quarter"),
    r("nmqgfg9lr70", "quarter"),
  ]),

  // M29
  measure( [
    r("nmqgfg9lr71", "quarter"),
    r("nmqgfg9lr72", "quarter"),
    r("nmqgfg9lr73", "quarter"),
    r("nmqgfg9lr74", "quarter"),
  ]),

  // M30 — final barline
  measure( [
    r("nmqgfkt6m7x", "quarter"),
    r("nmqgfkt6m7y", "quarter"),
    r("nmqgfkt6m7z", "quarter"),
    r("nmqgfkt6m80", "quarter"),
  ]),
]

// ── Lyric lines ────────────────────────────────────────────────────────────

const sopranoLyrics: LyricLine[] = [
  {
    verseNumber: 1,
    syllables: {
      "s0-0": { text: "In", connector: "hyphen" },
      "s0-1": { text: "do", connector: "hyphen" },
      "s0-2": { text: "ne", connector: "hyphen" },
      "s0-3": { text: "sia", connector: "none" },
      "s4-1": { text: "re", connector: "hyphen" },
      "s4-2": { text: "mi", connector: "hyphen" },
      "s4-3": { text: "fa", connector: "none" },
      "s5-0": { text: "so", connector: "hyphen" },
      "s6-0": { text: "la", connector: "hyphen" },
      "s6-3": { text: ".", connector: "none" },
      "s7-2": { text: "si", connector: "none" },
      "s7-3": { text: "do", connector: "none" },
      "mmqgfmn5y30": { text: "a", connector: "hyphen" },
      "mmqgfh2mi6": { text: "ku", connector: "hyphen" },
      "mmqgfh7x8a": { text: "a", connector: "hyphen" },
      "mmqgfhbj6b": { text: "da", connector: "hyphen" },
      "mmqgfhc84c": { text: "lah", connector: "none" },
      "mmqgfhgwjd": { text: "a", connector: "hyphen" },
      "mmqgfho91l": { text: "nak", connector: "none" },
      "mmqgfhsjim": { text: "gem", connector: "hyphen" },
      "mmqgfhv3tq": { text: "ba", connector: "hyphen" },
      "mmqgfhytsr": { text: "la", connector: "extend" },
      "mmqgfi04rs": { text: "", connector: "extend" },
      "mmqgfic9tt": { text: "se", connector: "hyphen" },
      "mmqgfiezzu": { text: "la", connector: "hyphen" },
      "mmqgfii4xy": { text: "lu", connector: "none" },
      "mmqgfixnoz": { text: "ri", connector: "hyphen" },
      "mmqgfiyir10": { text: "ang", connector: "none" },
      "mmqgfj4ft12": { text: "ser", connector: "hyphen" },
      "mmqgfj6ts16": { text: "ta", connector: "none" },
      "mmqgfja7x17": { text: "gem", connector: "hyphen" },
      "mmqgfjdn71b": { text: "bi", connector: "hyphen" },
      "mmqgfjg871f": { text: "ra", connector: "extend" },
      "mmqgfjg871g": { text: "", connector: "extend" },
      "mmqgfjn0f1k": { text: "ka", connector: "hyphen" },
      "mmqgfk1vs1n": { text: "re", connector: "hyphen" },
      "mmqgfk5z01s": { text: "na", connector: "none" },
      "mmqgfk8ob1t": { text: "a", connector: "hyphen" },
      "mmqgfkcle1u": { text: "ku", connector: "none" },
      "mmqgfkhew1v": { text: "ra", connector: "hyphen" },
      "mmqgfkkmi1z": { text: "jin", connector: "none" },
      "mmqgfkmio20": { text: "be", connector: "hyphen" },
      "mmqgfkpws24": { text: "ker", connector: "hyphen" },
      "mmqgfkrlf28": { text: "ja", connector: "extend" },
      "mmqgfkrlf29": { text: "", connector: "extend" },
      "mmqgflarg2m": { text: "tak", connector: "none" },
      "mmqgfl0a92f": { text: "per", connector: "hyphen" },
      "mmqgfldhe2n": { text: "nah", connector: "none" },
      "mmqgflfg02o": { text: "ma", connector: "hyphen" },
      "mmqgflfuj2p": { text: "las", connector: "none" },
      "mmqgflmax2t": { text: "a", connector: "hyphen" },
      "mmqgflmft2v": { text: "tau", connector: "hyphen" },
      "mmqgflmtm2w": { text: "pun", connector: "none" },
      "mmqgfloox2x": { text: "le", connector: "hyphen" },
      "mmqgfloyp2y": { text: "lah", connector: "hyphen" },
      "mmqgflpc42z": { text: "h", connector: "none" },
    },
  },
  {
    verseNumber: 2,
    syllables: {
      "mmqgfmn5y30": { text: "pa", connector: "hyphen" },
      "mmqgfh2mi6": { text: "da", connector: "hyphen" },
      "mmqgfh7x8a": { text: "mu", connector: "none" },
      "mmqgfhbj6b": { text: "ne", connector: "hyphen" },
      "mmqgfhc84c": { text: "g'ri", connector: "none" },
      "mmqgfhgwjd": { text: "ka", connector: "hyphen" },
      "mmqgfho91l": { text: "mi", connector: "none" },
      "mmqgfhsjim": { text: "ber", connector: "hyphen" },
      "mmqgfhv3tq": { text: "jan", connector: "hyphen" },
      "mmqgfhytsr": { text: "ji", connector: "extend" },
      "mmqgfi04rs": { text: "", connector: "extend" },
      "mmqgfic9tt": { text: "pa", connector: "hyphen" },
      "mmqgfiezzu": { text: "da", connector: "hyphen" },
      "mmqgfii4xy": { text: "mu", connector: "none" },
      "mmqgfixnoz": { text: "ne", connector: "hyphen" },
      "mmqgfiyir10": { text: "'gri", connector: "none" },
      "mmqgfj4ft12": { text: "ka", connector: "hyphen" },
      "mmqgfj6ts16": { text: "mi", connector: "none" },
      "mmqgfja7x17": { text: "ber", connector: "hyphen" },
      "mmqgfjdn71b": { text: "bak", connector: "hyphen" },
      "mmqgfjg871f": { text: "ti", connector: "extend" },
      "mmqgfjg871g": { text: "", connector: "extend" },
      "mmqgfjn0f1k": { text: "pa", connector: "hyphen" },
      "mmqgfk1vs1n": { text: "da", connector: "hyphen" },
      "mmqgfk5z01s": { text: "mu", connector: "none" },
      "mmqgfk8ob1t": { text: "ne", connector: "hyphen" },
      "mmqgfkcle1u": { text: "'gri", connector: "none" },
      "mmqgfkhew1v": { text: "ka", connector: "hyphen" },
      "mmqgfkkmi1z": { text: "mi", connector: "none" },
      "mmqgfkmio20": { text: "ber", connector: "hyphen" },
      "mmqgfkpws24": { text: "jan", connector: "hyphen" },
      "mmqgfkrlf28": { text: "ji", connector: "extend" },
      "mmqgfkrlf29": { text: "", connector: "extend" },
      "mmqgflarg2m": { text: "ba", connector: "hyphen" },
      "mmqgfl0a92f": { text: "gi", connector: "hyphen" },
      "mmqgfldhe2n": { text: "mu", connector: "none" },
      "mmqgflfg02o": { text: "ne", connector: "hyphen" },
      "mmqgflfuj2p": { text: "'gri", connector: "none" },
      "mmqgflmax2t": { text: "ji", connector: "hyphen" },
      "mmqgflmft2v": { text: "wa", connector: "hyphen" },
      "mmqgflmtm2w": { text: "ra", connector: "hyphen" },
      "mmqgfloox2x": { text: "ga", connector: "none" },
      "mmqgfloyp2y": { text: "ka", connector: "hyphen" },
      "mmqgflpc42z": { text: "mi.", connector: "none" },
    },
  },
]

const altoLyrics: LyricLine[] = [
  {
    verseNumber: 1,
    syllables: {
      "a6-0": { text: "A", connector: "hyphen" },
      "a7-2": { text: "ku", connector: "none" },
      "a7-3": { text: "a", connector: "hyphen" },
      "a8-0": { text: "da", connector: "hyphen" },
      "a9-0": { text: "lah", connector: "none" },
      "a9-3": { text: "a", connector: "hyphen" },
      "a9-4": { text: "nak", connector: "none" },
      "a9-5": { text: "gem", connector: "hyphen" },
      "a9-6": { text: "ba", connector: "hyphen" },
      "a9-7": { text: "la", connector: "none" },
      "a9-8": { text: "se", connector: "hyphen" },
      "a10-0": { text: "la", connector: "hyphen" },
      "a10-1": { text: "lu", connector: "extend" },
      "a10-2": { text: "", connector: "extend" },
      "a10-3": { text: "ri", connector: "hyphen" },
      "a10-4": { text: "ang", connector: "none" },
      "a10-5": { text: "ser", connector: "hyphen" },
      "a10-6": { text: "ta", connector: "none" },
      "a10-7": { text: "gemm", connector: "hyphen" },
      "a10-8": { text: "bi", connector: "hyphen" },
      "a11-0": { text: "ra", connector: "extend" },
      "a11-1": { text: "aa", connector: "extend" },
      "a11-2": { text: "aa", connector: "extend" },
      "a11-3": { text: "", connector: "extend" },
      "a11-4": { text: "", connector: "extend" },
      "nmqgfg9lr5b": { text: "test", connector: "none" },
    },
  },
]

const tenorLyrics: LyricLine[] = [
  {
    verseNumber: 1,
    syllables: {
      "nmqgfg9lr67": { text: "test", connector: "none" },
    },
  },
]

const bassLyrics: LyricLine[] = [
  {
    verseNumber: 1,
    syllables: {
      "nmqgfg9lr73": { text: "test", connector: "none" },
    },
  },
]

// ── Annotations ────────────────────────────────────────────────────────────

const annotations: Annotation[] = [
  { id: "ann-p-0", partId: "part-soprano", measureIndex: 0, noteId: "s0-0", endNoteId: null, type: "dynamic", value: "p", italic: false },
  { id: "ann-mf-5", partId: "part-soprano", measureIndex: 5, noteId: "s5-0", endNoteId: null, type: "dynamic", value: "mf", italic: false },
  { id: "ann-f-13", partId: "part-soprano", measureIndex: 13, noteId: "s13-0", endNoteId: null, type: "dynamic", value: "f", italic: false },
  { id: "ann-unis", partId: null, measureIndex: 0, noteId: "s0-0", endNoteId: null, type: "text", value: "unis.", italic: false },
  { id: "ann-cresc", partId: "part-alto", measureIndex: 7, noteId: "a7-0", endNoteId: null, type: "text", value: "cresc.", italic: true },
  { id: "ann-rit", partId: null, measureIndex: 14, noteId: "s14-0", endNoteId: null, type: "text", value: "rit.", italic: true },
  { id: "mmqn58ddw1", partId: "part-soprano", measureIndex: 9, noteId: "s9-0", endNoteId: null, type: "modulationCue", value: "[1#=1]", italic: false },
  { id: "mmqn5esipf", partId: "part-soprano", measureIndex: 6, noteId: "s6-0", endNoteId: null, type: "dynamic", value: "f", italic: false },
  { id: "mmqn5evxtg", partId: null, measureIndex: 6, noteId: "s6-0", endNoteId: null, type: "tempoChange", value: "120", italic: false },
  { id: "mmqngflsq1", partId: "part-soprano", measureIndex: 0, noteId: "s0-2", endNoteId: null, type: "dynamic", value: "mf", italic: false },
  { id: "mmqngfn5n2", partId: null, measureIndex: 0, noteId: "s0-2", endNoteId: null, type: "dynamic", value: "sfz", italic: false },
  { id: "mmqngftby3", partId: "part-soprano", measureIndex: 4, noteId: "s4-0", endNoteId: null, type: "dynamic", value: "mf", italic: false },
  { id: "mmqngfv6n4", partId: null, measureIndex: 4, noteId: "s4-0", endNoteId: null, type: "dynamic", value: "ff", italic: false },
  { id: "mmqngg0sa5", partId: "part-soprano", measureIndex: 8, noteId: "s8-0", endNoteId: null, type: "dynamic", value: "mf", italic: false },
  { id: "mmqngg2sa6", partId: null, measureIndex: 8, noteId: "s8-0", endNoteId: null, type: "text", value: "cresc.", italic: false },
  { id: "mmqni475p1", partId: "part-soprano", measureIndex: 12, noteId: "s12-2", endNoteId: null, type: "dynamic", value: "sfz", italic: false },
  { id: "mmqni49lf2", partId: "part-soprano", measureIndex: 12, noteId: "s12-2", endNoteId: null, type: "text", value: "cresc.", italic: false },
  { id: "mmqni4b0k3", partId: "part-soprano", measureIndex: 12, noteId: "s12-2", endNoteId: null, type: "modulationCue", value: "[1=7]", italic: false },
  { id: "mmqni4bx74", partId: "part-soprano", measureIndex: 12, noteId: "s12-2", endNoteId: null, type: "tempoChange", value: "120", italic: false },
  { id: "mmqnkm16m5", partId: null, measureIndex: 14, noteId: "s14-0", endNoteId: null, type: "dynamic", value: "mf", italic: false },
  { id: "mmqnkm5n66", partId: null, measureIndex: 14, noteId: "s14-0", endNoteId: null, type: "text", value: "cresc.", italic: false },
  { id: "mmqnknpg47", partId: null, measureIndex: 16, noteId: "nmqnkaoly9", endNoteId: null, type: "dynamic", value: "pp", italic: false },
  { id: "mmqnknr388", partId: null, measureIndex: 16, noteId: "nmqnkaoly9", endNoteId: null, type: "text", value: "cresc.", italic: false },
  { id: "mmqnknrn89", partId: null, measureIndex: 16, noteId: "nmqnkaoly9", endNoteId: null, type: "modulationCue", value: "[1=7]", italic: false },
  { id: "mmqnkns44a", partId: null, measureIndex: 16, noteId: "nmqnkaoly9", endNoteId: null, type: "tempoChange", value: "120", italic: false },
  { id: "mmqnl2wfub", partId: "part-soprano", measureIndex: 15, noteId: "nmqnkao711", endNoteId: null, type: "dynamic", value: "mf", italic: false },
  { id: "ann-bagimu-sys", partId: null, measureIndex: 21, noteId: null, endNoteId: null, type: "text", value: "a tempo", italic: true },
  { id: "ann-tenor-mf", partId: "part-tenor", measureIndex: 21, noteId: null, endNoteId: null, type: "dynamic", value: "mf", italic: false },
  { id: "ann-bass-div", partId: "part-bass", measureIndex: 23, noteId: null, endNoteId: null, type: "text", value: "div.", italic: true },

  // ── Hairpins ───────────────────────────────────────────────────────────
  // Disjoint hairpins, same bar — should share one level, not stack.
  { id: "ann-hairpin-cresc-a1", partId: "part-alto", measureIndex: 1, noteId: "a1-0", endNoteId: "a1-3", type: "hairpin", value: "cresc", italic: false },
  { id: "ann-hairpin-dim-a1", partId: "part-alto", measureIndex: 1, noteId: "a1-4", endNoteId: "a1-7", type: "hairpin", value: "dim", italic: false },
  // Spans the row0/row1 break.
  { id: "ann-hairpin-rowsplit", partId: "part-soprano", measureIndex: 3, noteId: "s3-2", endNoteId: "s4-1", type: "hairpin", value: "cresc", italic: false },
  // Single-note hairpin.
  { id: "ann-hairpin-single", partId: "part-alto", measureIndex: 2, noteId: "a2-8", endNoteId: "a2-8", type: "hairpin", value: "cresc", italic: false },

  // ── Navigation marks ───────────────────────────────────────────────────
  { id: "ann-nav-segno", partId: null, measureIndex: 8, noteId: null, endNoteId: null, type: "navigation", value: "segno", italic: false },
  { id: "ann-nav-fine", partId: null, measureIndex: 30, noteId: null, endNoteId: null, type: "navigation", value: "Fine", italic: false },

  // ── Rehearsal marks ────────────────────────────────────────────────────
  // Both sit on a row's first measure (lineBreaks 21 and 25).
  { id: "ann-rehearsal-a", partId: null, measureIndex: 21, noteId: null, endNoteId: null, type: "rehearsal", value: "A", italic: false },
  { id: "ann-rehearsal-b", partId: null, measureIndex: 25, noteId: null, endNoteId: null, type: "rehearsal", value: "B", italic: false },
]

// ── Slurs ──────────────────────────────────────────────────────────────────

const slurs: Slur[] = [
  { id: "slur-1", partId: "part-soprano", startNoteId: "s1-0", endNoteId: "s1-7", direction: "above" },
  { id: "mmqnmvovk4", partId: "part-alto", startNoteId: "a11-0", endNoteId: "a12-2", direction: "above" },
  { id: "slur-bagimu-s23", partId: "part-soprano", startNoteId: "mmqgfmn5y30", endNoteId: "mmqgfhytsr", direction: "above" },
  // Below-facing slur.
  { id: "slur-below-s5", partId: "part-soprano", startNoteId: "s5-0", endNoteId: "s5-2", direction: "below" },
  // Interior notes (2 overlines) taller than the eighth-note endpoints (1) — arc clearance test.
  { id: "slur-tall-interior-s2", partId: "part-soprano", startNoteId: "s2-0", endNoteId: "s2-4", direction: "above" },
]

// ── Voltas ─────────────────────────────────────────────────────────────────
// Adjacent 1st/2nd endings right after the M0-M4 repeat, single measure each.

const voltas: Score["voltas"] = [
  { id: "volta-1", startIndex: 5, endIndex: 5, text: "1." },
  { id: "volta-2", startIndex: 6, endIndex: 6, text: "2." },
]

// ── Chords ─────────────────────────────────────────────────────────────────
// Beats 1 and 3 of M23-M26. Bb and F#m7b5 exercise the flat / sharp sign substitution.

const BEAT_3 = 2 * CHORD_TICKS_PER_QUARTER

const chords: ChordSymbol[] = [
  { id: "chord-m23-1", measureIndex: 23, tickOffset: 0, text: "C" },
  { id: "chord-m23-3", measureIndex: 23, tickOffset: BEAT_3, text: "Am" },
  { id: "chord-m24-1", measureIndex: 24, tickOffset: 0, text: "F" },
  { id: "chord-m24-3", measureIndex: 24, tickOffset: BEAT_3, text: "C/E" },
  { id: "chord-m25-1", measureIndex: 25, tickOffset: 0, text: "Dm7" },
  { id: "chord-m25-3", measureIndex: 25, tickOffset: BEAT_3, text: "G7" },
  { id: "chord-m26-1", measureIndex: 26, tickOffset: 0, text: "Bb" },
  { id: "chord-m26-3", measureIndex: 26, tickOffset: BEAT_3, text: "F#m7b5" },
]

// ── Demo Score ─────────────────────────────────────────────────────────────

export const DEMO_SCORE: Score = {
  id: "demo-score-001",
  version: CURRENT_VERSION,
  title: "Demo Score",
  subtitle: "M1–M6 feature coverage + Bagimu Negeri (measures 22–31)",
  composer: "This is composer",
  composerLabel: "ComposerLabel",
  lyricist: "This is lyricist",
  arranger: "This is arranger",
  footerText: "Fonata — Demo Score",
  keySignature: { type: "fourths", value: 1 },
  tonicMode: "do",
  timeSignature: { numerator: 4, denominator: 4 },
  tempo: { bpm: 72, label: "Andante" },
  parts: [
    {
      id: "part-soprano",
      name: "Soprano",
      color: "var(--voice-soprano)",
      visible: true,
      measures: sopranoMeasures,
      lyricLines: sopranoLyrics,
      hideEmptyVerses: false, hideWhenEmpty: false,
    },
    {
      id: "part-alto",
      name: "Alto",
      color: "var(--voice-alto)",
      visible: true,
      measures: altoMeasures,
      lyricLines: altoLyrics,
      hideEmptyVerses: false, hideWhenEmpty: false,
    },
    {
      id: "part-tenor",
      name: "Tenor",
      color: "var(--voice-tenor)",
      visible: true,
      measures: tenorMeasures,
      lyricLines: tenorLyrics,
      hideEmptyVerses: false, hideWhenEmpty: false,
    },
    {
      id: "part-bass",
      name: "Bass",
      color: "var(--voice-bass)",
      visible: true,
      measures: bassMeasures,
      lyricLines: bassLyrics,
      hideEmptyVerses: false, hideWhenEmpty: false,
    },
  ],
  measureProperties: demoMeasureProperties,
  layoutMode: "onePerRow",
  measuresPerRow: 4,
  lineBreaks: [4, 21, 25],
  pageBreaks: [],
  slurs,
  annotations,
  voltas,
  chords,
  displaySettings: DEFAULT_DISPLAY_SETTINGS,
  createdAt: "2026-05-08T00:00:00.000Z",
  updatedAt: "2026-07-04T06:33:05.578Z",
}
