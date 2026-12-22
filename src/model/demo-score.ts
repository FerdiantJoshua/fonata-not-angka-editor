import type { Score, Note, Measure, MeasureProperty, LyricLine, Annotation, Slur, ChordSymbol, DivisiPitch } from "./types"
import { CURRENT_VERSION, DEFAULT_DISPLAY_SETTINGS } from "./constants"
import { CHORD_TICKS_PER_QUARTER } from "./accessors/ticks"

// ─────────────────────────────────────────────────────────────────────────────
// DEMO SCORE — every feature once. 41 bars × 4 parts.
// Same music as sample/Demo Score.fonata and sample/musicxml/Demo Score.musicxml.
//
// 1. Edit this file.
// 2. Re-save both sample files by hand.
//
// Ids like "s4-1" are old leftovers. They only need to be unique.
// sample/demo-score-sample.json is older (31 bars). Not kept in sync.
// ─────────────────────────────────────────────────────────────────────────────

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

// One split pitch (Note.divisi entry).
function dp(degree: DivisiPitch["degree"], octave = 0): DivisiPitch {
  return { degree, octave, accidental: null }
}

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

// One entry per bar, shared by all parts.
const demoMeasureProperties: MeasureProperty[] = [
  measureProperty("normal", { partialLength: { numerator: 1, denominator: 2 } }),   // bar 1 (index 0)
  measureProperty("normal"),   // bar 2 (index 1)
  measureProperty("normal"),   // bar 3 (index 2)
  measureProperty("normal"),   // bar 4 (index 3)
  measureProperty("double"),   // bar 5 (index 4)
  measureProperty("normal", { collapsed: true, collapseGroupSize: 4 }),   // bar 6 (index 5)
  measureProperty("normal", { collapsed: true }),   // bar 7 (index 6)
  measureProperty("normal", { collapsed: true }),   // bar 8 (index 7)
  measureProperty("normal", { collapsed: true }),   // bar 9 (index 8)
  measureProperty("normal"),   // bar 10 (index 9)
  measureProperty("normal"),   // bar 11 (index 10)
  measureProperty("normal", { keyChange: { key: "D", tonicMode: "do" } }),   // bar 12 (index 11)
  measureProperty("normal"),   // bar 13 (index 12)
  measureProperty("double"),   // bar 14 (index 13)
  measureProperty("normal"),   // bar 15 (index 14)
  measureProperty("normal", { keyChange: { key: "Db", tonicMode: "do" } }),   // bar 16 (index 15)
  measureProperty("heavy"),   // bar 17 (index 16) — added for coverage
  measureProperty("normal"),   // bar 18 (index 17)
  measureProperty("normal"),   // bar 19 (index 18)
  measureProperty("normal", { repeatStart: true }),   // bar 20 (index 19) — added for coverage
  measureProperty("normal", { repeatEnd: true, repetitionCount: 3 }),   // bar 21 (index 20) — added for coverage
  measureProperty("normal"),   // bar 22 (index 21)
  measureProperty("normal", { timeSignatureChange: { numerator: 3, denominator: 4 } }),   // bar 23 (index 22)
  measureProperty("normal", { timeSignatureChange: { numerator: 4, denominator: 4 }, keyChange: { key: "C", tonicMode: "do" } }),   // bar 24 (index 23)
  measureProperty("double-heavy"),   // bar 25 (index 24) — added for coverage
  measureProperty("double"),   // bar 26 (index 25)
  measureProperty("normal", { repeatStart: true }),   // bar 27 (index 26)
  measureProperty("normal"),   // bar 28 (index 27)
  measureProperty("normal"),   // bar 29 (index 28)
  measureProperty("normal", { repeatEnd: true }),   // bar 30 (index 29)
  measureProperty("normal"),   // bar 31 (index 30)
  measureProperty("normal"),   // bar 32 (index 31)
  measureProperty("normal"),   // bar 33 (index 32)
  measureProperty("normal", { keyChange: { key: "F", tonicMode: "la" } }),   // bar 34 (index 33) — added for coverage
  measureProperty("normal"),   // bar 35 (index 34)
  measureProperty("double"),   // bar 36 (index 35)
  measureProperty("normal", { timeSignatureChange: { numerator: 6, denominator: 8, italic: true, bold: true } }),   // bar 37 (index 36)
  measureProperty("normal"),   // bar 38 (index 37)
  measureProperty("normal"),   // bar 39 (index 38)
  measureProperty("normal"),   // bar 40 (index 39)
  measureProperty("final", { partialLength: { numerator: 3, denominator: 8 } }),   // bar 41 (index 40)
]

// ── Soprano ──
const sopranoMeasures: Measure[] = [
  // bar 1 (index 0)
  measure([
    r("nmwppeix06d", "quarter"),
    r("nmwppe68v5w", "quarter"),
  ]),
  // bar 2 (index 1)
  measure([
    n("nmwppdoqt58", 1, "quarter"),
    n("nmwppdoqt59", 3, "quarter"),
    n("nmwppdoqt5a", 5, "quarter"),
    n("nmwppdoqt5b", 1, "quarter", { octave: 1, accidental: "natural", divisi: [{"degree":5,"octave":0,"accidental":null}] }),
  ]),
  // bar 3 (index 2)
  measure([
    n("s1-0", 5, "eighth"),
    n("s1-1", 1, "eighth", { octave: 1 }),
    n("s1-2", 3, "eighth"),
    n("s1-3", 5, "eighth"),
    n("s1-4", 1, "eighth", { octave: 1 }),
    n("s1-5", 3, "eighth"),
    n("s1-6", 5, "eighth"),
    n("s1-7", 3, "eighth"),
  ]),
  // bar 4 (index 3)
  measure([
    n("s2-0", 1, "eighth", { accidental: "sharp" }),
    d("s2-1", "sixteenth"),
    n("s2-2", 3, "eighth", { articulations: ["accent"] }),
    d("s2-3", "sixteenth"),
    n("s2-4", 5, "eighth", { accidental: "flat", articulations: ["fermata"] }),
    d("s2-5", "sixteenth"),
    n("s2-6", 7, "eighth"),
    d("s2-7", "sixteenth"),
    n("s2-8", 1, "quarter", { tied: true }),
  ]),
  // bar 5 (index 4)
  measure([
    n("s3-0", 5, "eighth", { octave: 2, articulations: ["accent"] }),
    n("s3-1", 3, "eighth", { articulations: ["tenuto"] }),
    n("s3-2", 1, "eighth"),
    n("s3-3", 3, "eighth", { articulations: ["staccato"] }),
    n("s3-4", 5, "eighth", { octave: 1, accidental: "natural" }),
    n("s3-5", 6, "eighth", { octave: -1 }),
    n("s3-6", 7, "quarter", { articulations: ["fermata"] }),
  ]),
  // bar 6 (index 5)
  measure([
    r("nmwpphg5u81", "quarter"),
    r("nmwpphg5u82", "quarter"),
    r("nmwpphg5u83", "quarter"),
    r("nmwpphg5u84", "quarter"),
  ]),
  // bar 7 (index 6)
  measure([
    r("nmwpphgmu8h", "quarter"),
    r("nmwpphgmu8i", "quarter"),
    r("nmwpphgmu8j", "quarter"),
    r("nmwpphgmu8k", "quarter"),
  ]),
  // bar 8 (index 7)
  measure([
    r("nmwpphhbm8x", "quarter"),
    r("nmwpphhbm8y", "quarter"),
    r("nmwpphhbm8z", "quarter"),
    r("nmwpphhbm90", "quarter"),
  ]),
  // bar 9 (index 8)
  measure([
    r("nmwpphhfa9d", "quarter"),
    r("nmwpphhfa9e", "quarter"),
    r("nmwpphhfa9f", "quarter"),
    r("nmwpphhfa9g", "quarter"),
  ]),
  // bar 10 (index 9)
  measure([
    n("s4-0", 5, "quarter", { tied: true }),
    n("s4-1", 5, "quarter", { tied: true }),
    n("s4-2", 3, "quarter", { tied: true }),
    n("s4-3", 3, "quarter"),
  ]),
  // bar 11 (index 10)
  measure([
    n("s5-0", 5, "quarter"),
    d("s5-1", "quarter"),
    n("s5-2", 3, "quarter"),
    d("s5-3", "quarter"),
  ]),
  // bar 12 (index 11)
  measure([
    n("s6-0", 1, "quarter"),
    d("s6-1", "quarter"),
    d("s6-2", "quarter"),
    d("s6-3", "quarter"),
  ]),
  // bar 13 (index 12)
  measure([
    r("s7-0", "quarter"),
    r("s7-1", "quarter"),
    n("s7-2", 1, "quarter"),
    n("s7-3", 3, "quarter"),
  ]),
  // bar 14 (index 13)
  measure([
    r("s8-0", "quarter"),
    r("s8-1", "quarter"),
    r("s8-2", "quarter"),
    r("s8-3", "quarter"),
  ]),
  // bar 15 (index 14)
  measure([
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
  // bar 16 (index 15)
  measure([
    n("s10-0", 1, "quarter"),
    n("s10-1", 2, "eighth"),
    d("s10-2", "sixteenth"),
    n("s10-3", 3, "sixteenth"),
    n("s10-4", 4, "eighth", { tuplet: {"position":"start","ratio":{"actual":3,"normal":2}} }),
    n("s10-5", 5, "eighth", { tuplet: {"position":"middle","ratio":{"actual":3,"normal":2}} }),
    n("s10-6", 6, "eighth", { tuplet: {"position":"end","ratio":{"actual":3,"normal":2}} }),
    n("s10-7", 7, "eighth"),
    n("s10-8", 1, "eighth", { octave: 1 }),
  ]),
  // bar 17 (index 16)
  measure([
    n("s11-0", 1, "quarter", { tuplet: {"position":"start","ratio":{"actual":3,"normal":2}} }),
    n("s11-1", 3, "quarter", { tuplet: {"position":"middle","ratio":{"actual":3,"normal":2}} }),
    n("s11-2", 5, "quarter", { tuplet: {"position":"end","ratio":{"actual":3,"normal":2}} }),
    n("s11-3", 7, "quarter"),
    n("s11-4", 1, "quarter", { octave: 1 }),
  ]),
  // bar 18 (index 17)
  measure([
    n("s12-0", 1, "quarter"),
    n("s12-1", 2, "quarter"),
    n("s12-2", 3, "quarter"),
    n("s12-3", 4, "sixteenth", { tuplet: {"position":"start","ratio":{"actual":5,"normal":4}} }),
    n("s12-4", 5, "sixteenth", { tuplet: {"position":"middle","ratio":{"actual":5,"normal":4}} }),
    n("s12-5", 6, "sixteenth", { tuplet: {"position":"middle","ratio":{"actual":5,"normal":4}} }),
    n("s12-6", 7, "sixteenth", { tuplet: {"position":"middle","ratio":{"actual":5,"normal":4}} }),
    n("s12-7", 1, "sixteenth", { octave: 1, tuplet: {"position":"end","ratio":{"actual":5,"normal":4}} }),
  ]),
  // bar 19 (index 18)
  measure([
    n("s13-0", 1, "eighth", { tuplet: {"position":"start","ratio":{"actual":7,"normal":6}} }),
    n("s13-1", 2, "eighth", { tuplet: {"position":"middle","ratio":{"actual":7,"normal":6}} }),
    n("s13-2", 3, "eighth", { tuplet: {"position":"middle","ratio":{"actual":7,"normal":6}} }),
    n("s13-3", 4, "eighth", { tuplet: {"position":"middle","ratio":{"actual":7,"normal":6}} }),
    n("s13-4", 5, "eighth", { tuplet: {"position":"middle","ratio":{"actual":7,"normal":6}} }),
    n("s13-5", 6, "eighth", { tuplet: {"position":"middle","ratio":{"actual":7,"normal":6}} }),
    n("s13-6", 7, "eighth", { tuplet: {"position":"end","ratio":{"actual":7,"normal":6}} }),
    n("s13-7", 1, "quarter"),
  ]),
  // bar 20 (index 19)
  measure([
    n("s14-0", 1, "half", { tuplet: {"position":"start","ratio":{"actual":3,"normal":2}} }),
    n("s14-1", 3, "half", { tuplet: {"position":"middle","ratio":{"actual":3,"normal":2}} }),
    n("s14-2", 5, "half", { tuplet: {"position":"end","ratio":{"actual":3,"normal":2}} }),
  ]),
  // bar 21 (index 20)
  measure([
    r("nmqnkao711", "quarter"),
    r("nmqnkao712", "quarter"),
    r("nmqnkao713", "quarter"),
  ]),
  // bar 22 (index 21)
  measure([
    r("nmqnkaoly9", "quarter"),
    r("nmqnkaolya", "quarter"),
    r("nmqnkaolyb", "quarter"),
    r("nmqnkaolyc", "quarter"),
  ]),
  // bar 23 (index 22)
  measure([
    n("mmqnkaw911", 1, "quarter"),
    n("mmqnkawak2", 2, "quarter"),
    n("mmqnkawcn3", 3, "quarter"),
  ]),
  // bar 24 (index 23)
  measure([
    r("nmqnkaqf1p", "quarter"),
    r("nmqnkaqf1q", "quarter"),
    r("nmqnkaqf1r", "quarter"),
    r("nmqnkaqf1s", "quarter"),
  ]),
  // bar 25 (index 24)
  measure([
    r("nmqnkaqjgx", "quarter"),
    r("nmqnkaqjgy", "quarter"),
    r("nmqnkaqjgz", "quarter"),
    r("nmqnkaqjg10", "quarter"),
  ]),
  // bar 26 (index 25)
  measure([
    r("nmqnlj10g1d", "quarter"),
    r("nmqnlj10g1e", "quarter"),
    r("nmqnlj10g1f", "quarter"),
    r("nmqnlj10g1g", "quarter"),
  ]),
  // bar 27 (index 26)
  measure([
    r("nmqgfg9lr3l", "quarter"),
    r("nmqgfg9lr3m", "quarter"),
    r("nmqgfg9lr3n", "quarter"),
    r("nmqgfg9lr3o", "quarter"),
  ]),
  // bar 28 (index 27)
  measure([
    r("nmqgfi6dd75", "quarter"),
    r("nmqgfi6dd76", "quarter"),
    r("nmqgfi6dd77", "quarter"),
    r("nmqgfi6dd78", "quarter"),
  ]),
  // bar 29 (index 28)
  measure([
    n("mmqgfmn5y30", 5, "quarter", { accidental: "sharp" }),
    n("mmqgfh2mi6", 1, "eighth", { octave: 1 }),
    d("mmqgfh7028", "sixteenth"),
    n("mmqgfh7x8a", 6, "sixteenth"),
    n("mmqgfhbj6b", 5, "quarter"),
    n("mmqgfhc84c", 3, "quarter"),
  ]),
  // bar 30 (index 29)
  measure([
    n("mmqgfhgwjd", 5, "eighth"),
    d("mmqgfhl8ai", "sixteenth"),
    n("mmqgfho91l", 5, "sixteenth"),
    n("mmqgfhsjim", 1, "eighth"),
    d("mmqgfhuh2o", "sixteenth"),
    n("mmqgfhv3tq", 2, "sixteenth"),
    n("mmqgfhytsr", 3, "quarter", { octave: 1 }),
    d("mmqgfi04rs", "quarter"),
  ]),
  // bar 31 (index 30)
  measure([
    n("mmqgfic9tt", 4, "quarter", { octave: 1 }),
    n("mmqgfiezzu", 5, "eighth", { octave: 1 }),
    d("mmqgfigmow", "sixteenth"),
    n("mmqgfii4xy", 5, "sixteenth", { octave: 1 }),
    n("mmqgfixnoz", 3, "quarter", { octave: 1 }),
    n("mmqgfiyir10", 1, "quarter", { octave: 1 }),
  ]),
  // bar 32 (index 31)
  measure([
    n("mmqgfj4ft12", 1, "eighth", { octave: 1 }),
    d("mmqgfj6kw14", "sixteenth"),
    n("mmqgfj6ts16", 1, "sixteenth", { octave: 1 }),
    n("mmqgfja7x17", 2, "eighth", { octave: 1 }),
    d("mmqgfjcra19", "sixteenth"),
    n("mmqgfjdn71b", 3, "sixteenth", { octave: 1 }),
    n("mmqgfjg871f", 2, "quarter", { octave: 1 }),
    d("mmqgfjg871g", "quarter"),
  ]),
  // bar 33 (index 32)
  measure([
    n("mmqgfjn0f1k", 5, "quarter"),
    n("mmqgfk1vs1n", 1, "eighth", { octave: 1 }),
    d("mmqgfk4i11p", "sixteenth"),
    n("mmqgfk5z01s", 6, "sixteenth"),
    n("mmqgfk8ob1t", 5, "quarter"),
    n("mmqgfkcle1u", 3, "quarter"),
  ]),
  // bar 34 (index 33)
  measure([
    n("mmqgfkhew1v", 5, "eighth"),
    d("mmqgfkjgk1x", "sixteenth"),
    n("mmqgfkkmi1z", 5, "sixteenth"),
    n("mmqgfkmio20", 1, "eighth", { octave: 1 }),
    d("mmqgfko5e22", "sixteenth"),
    n("mmqgfkpws24", 2, "sixteenth", { octave: 1 }),
    n("mmqgfkrlf28", 3, "quarter", { octave: 1 }),
    d("mmqgfkrlf29", "quarter"),
  ]),
  // bar 35 (index 34)
  measure([
    n("mmqgflarg2m", 4, "quarter", { octave: 1 }),
    n("mmqgfl0a92f", 5, "eighth", { octave: 1 }),
    d("mmqgfl1ey2h", "sixteenth"),
    n("mmqgfldhe2n", 5, "sixteenth", { octave: 1 }),
    n("mmqgflfg02o", 3, "quarter", { octave: 1 }),
    n("mmqgflfuj2p", 1, "quarter", { octave: 1 }),
  ]),
  // bar 36 (index 35)
  measure([
    r("mmqgfllmo2q", "sixteenth"),
    n("mmqgflmax2t", 2, "sixteenth", { octave: 1 }),
    n("mmqgflmft2v", 3, "sixteenth", { octave: 1 }),
    n("mmqgflmtm2w", 4, "sixteenth", { octave: 1 }),
    n("mmqgfloox2x", 3, "quarter", { octave: 1 }),
    n("mmqgfloyp2y", 2, "quarter", { octave: 1 }),
    n("mmqgflpc42z", 1, "quarter", { octave: 1 }),
  ]),
  // bar 37 (index 36)
  measure([
    r("nmwppa8ulk", "eighth"),
    r("nmwppaxyv11", "eighth"),
    r("nmwppa8ull", "eighth"),
    r("nmwppaz6x13", "eighth"),
    r("nmwppa8ulm", "eighth"),
    r("nmwppb0uk16", "eighth"),
  ]),
  // bar 38 (index 37)
  measure([
    r("nmwppbhgz3h", "eighth"),
    r("nmwppbhgz3i", "eighth"),
    r("nmwppbhgz3j", "eighth"),
    r("nmwppbhgz3k", "eighth"),
    r("nmwppbhgz3l", "eighth"),
    r("nmwppbhgz3m", "eighth"),
  ]),
  // bar 39 (index 38)
  measure([
    r("nmwppbfcw2t", "eighth"),
    r("nmwppbfcw2u", "eighth"),
    r("nmwppbfcw2v", "eighth"),
    r("nmwppbfcw2w", "eighth"),
    r("nmwppbfcw2x", "eighth"),
    r("nmwppbfcw2y", "eighth"),
  ]),
  // bar 40 (index 39)
  measure([
    r("nmwppbdez25", "eighth"),
    r("nmwppbdez26", "eighth"),
    r("nmwppbdez27", "eighth"),
    r("nmwppbdez28", "eighth"),
    r("nmwppbdez29", "eighth"),
    r("nmwppbdez2a", "eighth"),
  ]),
  // bar 41 (index 40)
  measure([
    r("nmwppeqlk6x", "eighth"),
    r("nmwppewqb7m", "eighth"),
    r("nmwppf15n7r", "eighth"),
  ]),
]

// ── Alto ──
const altoMeasures: Measure[] = [
  // bar 1 (index 0)
  measure([
    r("nmwppeix06e", "quarter"),
    r("nmwppe7nr60", "quarter"),
  ]),
  // bar 2 (index 1)
  measure([
    n("nmwppdoqt5c", 3, "quarter", { octave: -1 }),
    n("nmwppdoqt5d", 5, "quarter", { octave: -1 }),
    n("nmwppdoqt5e", 1, "quarter"),
    n("nmwppdoqt5f", 5, "quarter", { accidental: "natural", divisi: [{"degree":3,"octave":0,"accidental":null},{"degree":1,"octave":0,"accidental":null}] }),
  ]),
  // bar 3 (index 2)
  measure([
    n("a1-0", 3, "eighth"),
    n("a1-1", 5, "eighth"),
    n("a1-2", 3, "eighth", { accidental: "sharp" }),
    n("a1-3", 5, "eighth"),
    n("a1-4", 3, "eighth"),
    n("a1-5", 5, "eighth"),
    n("a1-6", 3, "eighth"),
    n("a1-7", 5, "eighth"),
  ]),
  // bar 4 (index 3)
  measure([
    n("a2-0", 3, "eighth"),
    d("a2-1", "sixteenth"),
    n("a2-2", 5, "eighth", { articulations: ["accent"] }),
    d("a2-3", "sixteenth"),
    n("a2-4", 3, "eighth", { articulations: ["fermata"] }),
    d("a2-5", "sixteenth"),
    n("a2-6", 5, "eighth"),
    d("a2-7", "sixteenth"),
    n("a2-8", 3, "quarter", { tied: true }),
  ]),
  // bar 5 (index 4)
  measure([
    n("a3-0", 3, "eighth"),
    n("a3-1", 5, "eighth"),
    n("a3-2", 3, "eighth"),
    n("a3-3", 5, "eighth"),
    n("a3-4", 3, "eighth"),
    n("a3-5", 5, "eighth"),
    n("a3-6", 3, "quarter"),
  ]),
  // bar 6 (index 5)
  measure([
    r("nmwpphg5u85", "quarter"),
    r("nmwpphg5u86", "quarter"),
    r("nmwpphg5u87", "quarter"),
    r("nmwpphg5u88", "quarter"),
  ]),
  // bar 7 (index 6)
  measure([
    r("nmwpphgmu8l", "quarter"),
    r("nmwpphgmu8m", "quarter"),
    r("nmwpphgmu8n", "quarter"),
    r("nmwpphgmu8o", "quarter"),
  ]),
  // bar 8 (index 7)
  measure([
    r("nmwpphhbm91", "quarter"),
    r("nmwpphhbm92", "quarter"),
    r("nmwpphhbm93", "quarter"),
    r("nmwpphhbm94", "quarter"),
  ]),
  // bar 9 (index 8)
  measure([
    r("nmwpphhfa9h", "quarter"),
    r("nmwpphhfa9i", "quarter"),
    r("nmwpphhfa9j", "quarter"),
    r("nmwpphhfa9k", "quarter"),
  ]),
  // bar 10 (index 9)
  measure([
    n("a4-0", 3, "quarter"),
    n("a4-1", 5, "quarter"),
    n("a4-2", 1, "quarter"),
    n("a4-3", 3, "quarter"),
  ]),
  // bar 11 (index 10)
  measure([
    n("a5-0", 3, "quarter"),
    d("a5-1", "quarter"),
    n("a5-2", 1, "quarter"),
    d("a5-3", "quarter"),
  ]),
  // bar 12 (index 11)
  measure([
    n("a6-0", 5, "quarter"),
    d("a6-1", "quarter"),
    d("a6-2", "quarter"),
    d("a6-3", "quarter"),
  ]),
  // bar 13 (index 12)
  measure([
    r("a7-0", "quarter"),
    r("a7-1", "quarter"),
    n("a7-2", 5, "quarter"),
    n("a7-3", 3, "quarter"),
  ]),
  // bar 14 (index 13)
  measure([
    r("a8-0", "quarter"),
    r("a8-1", "quarter"),
    r("a8-2", "quarter"),
    r("a8-3", "quarter"),
  ]),
  // bar 15 (index 14)
  measure([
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
  // bar 16 (index 15)
  measure([
    n("a10-0", 3, "quarter"),
    n("a10-1", 5, "eighth"),
    d("a10-2", "sixteenth"),
    n("a10-3", 3, "sixteenth"),
    n("a10-4", 1, "eighth", { tuplet: {"position":"start","ratio":{"actual":3,"normal":2}} }),
    n("a10-5", 3, "eighth", { tuplet: {"position":"middle","ratio":{"actual":3,"normal":2}} }),
    n("a10-6", 5, "eighth", { tuplet: {"position":"end","ratio":{"actual":3,"normal":2}} }),
    n("a10-7", 3, "eighth"),
    n("a10-8", 1, "eighth"),
  ]),
  // bar 17 (index 16)
  measure([
    n("a11-0", 3, "quarter", { tuplet: {"position":"start","ratio":{"actual":3,"normal":2}} }),
    n("a11-1", 1, "quarter", { tuplet: {"position":"middle","ratio":{"actual":3,"normal":2}} }),
    n("a11-2", 3, "quarter", { tuplet: {"position":"end","ratio":{"actual":3,"normal":2}} }),
    n("a11-3", 5, "quarter"),
    n("a11-4", 3, "quarter"),
  ]),
  // bar 18 (index 17)
  measure([
    n("a12-0", 5, "quarter"),
    n("a12-1", 3, "quarter"),
    n("a12-2", 1, "quarter"),
    n("a12-3", 3, "sixteenth", { tuplet: {"position":"start","ratio":{"actual":5,"normal":4}} }),
    n("a12-4", 5, "sixteenth", { tuplet: {"position":"middle","ratio":{"actual":5,"normal":4}} }),
    n("a12-5", 3, "sixteenth", { tuplet: {"position":"middle","ratio":{"actual":5,"normal":4}} }),
    n("a12-6", 1, "sixteenth", { tuplet: {"position":"middle","ratio":{"actual":5,"normal":4}} }),
    n("a12-7", 3, "sixteenth", { tuplet: {"position":"end","ratio":{"actual":5,"normal":4}} }),
  ]),
  // bar 19 (index 18)
  measure([
    n("a13-0", 3, "eighth", { tuplet: {"position":"start","ratio":{"actual":7,"normal":6}} }),
    n("a13-1", 5, "eighth", { tuplet: {"position":"middle","ratio":{"actual":7,"normal":6}} }),
    n("a13-2", 3, "eighth", { tuplet: {"position":"middle","ratio":{"actual":7,"normal":6}} }),
    n("a13-3", 5, "eighth", { tuplet: {"position":"middle","ratio":{"actual":7,"normal":6}} }),
    n("a13-4", 3, "eighth", { tuplet: {"position":"middle","ratio":{"actual":7,"normal":6}} }),
    n("a13-5", 5, "eighth", { tuplet: {"position":"middle","ratio":{"actual":7,"normal":6}} }),
    n("a13-6", 3, "eighth", { tuplet: {"position":"end","ratio":{"actual":7,"normal":6}} }),
    n("a13-7", 5, "quarter"),
  ]),
  // bar 20 (index 19)
  measure([
    n("a14-0", 3, "half", { tuplet: {"position":"start","ratio":{"actual":3,"normal":2}} }),
    n("a14-1", 5, "half", { tuplet: {"position":"middle","ratio":{"actual":3,"normal":2}} }),
    n("a14-2", 3, "half", { tuplet: {"position":"end","ratio":{"actual":3,"normal":2}} }),
  ]),
  // bar 21 (index 20)
  measure([
    r("nmqnkao715", "quarter"),
    r("nmqnkao716", "quarter"),
    r("nmqnkao717", "quarter"),
    r("nmqnkao718", "quarter"),
  ]),
  // bar 22 (index 21)
  measure([
    r("nmqnkaolyd", "quarter"),
    r("nmqnkaolye", "quarter"),
    r("nmqnkaolyf", "quarter"),
    r("nmqnkaolyg", "quarter"),
    r("a16-extra", "quarter"),
  ]),
  // bar 23 (index 22)
  measure([
    r("nmqnkaoz1l", "quarter"),
    r("nmqnkaoz1m", "quarter"),
    r("nmqnkaoz1n", "quarter"),
  ]),
  // bar 24 (index 23)
  measure([
    r("nmqnkaqf1t", "quarter"),
    r("nmqnkaqf1u", "quarter"),
    r("nmqnkaqf1v", "quarter"),
    r("nmqnkaqf1w", "quarter"),
  ]),
  // bar 25 (index 24)
  measure([
    r("nmqnkaqjg11", "quarter"),
    r("nmqnkaqjg12", "quarter"),
    r("nmqnkaqjg13", "quarter"),
    r("nmqnkaqjg14", "quarter"),
  ]),
  // bar 26 (index 25)
  measure([
    r("nmqnlj10g1h", "quarter"),
    r("nmqnlj10g1i", "quarter"),
    r("nmqnlj10g1j", "quarter"),
    r("nmqnlj10g1k", "quarter"),
  ]),
  // bar 27 (index 26)
  measure([
    r("nmqgfg9lr4h", "quarter"),
    r("nmqgfg9lr4i", "quarter"),
    r("nmqgfg9lr4j", "quarter"),
    r("nmqgfg9lr4k", "quarter"),
  ]),
  // bar 28 (index 27)
  measure([
    r("nmqgfi6dd79", "quarter"),
    r("nmqgfi6dd7a", "quarter"),
    r("nmqgfi6dd7b", "quarter"),
    r("nmqgfi6dd7c", "quarter"),
  ]),
  // bar 29 (index 28)
  measure([
    n("mmqgfmv8g31", 1, "quarter", { accidental: "flat" }),
    n("mmqgfrkma36", 5, "eighth"),
    n("mmqgfrleg38", 5, "eighth"),
    n("mmqgfn2kr34", 1, "quarter"),
    r("nmqgfg9lr4o", "quarter"),
  ]),
  // bar 30 (index 29)
  measure([
    r("nmqgfg9lr4p", "quarter"),
    r("nmqgfg9lr4q", "quarter"),
    r("nmqgfg9lr4r", "quarter"),
    r("nmqgfg9lr4s", "quarter"),
  ]),
  // bar 31 (index 30)
  measure([
    r("nmqgfg9lr4t", "quarter"),
    r("nmqgfg9lr4u", "quarter"),
    r("nmqgfg9lr4v", "quarter"),
    r("nmqgfg9lr4w", "quarter"),
  ]),
  // bar 32 (index 31)
  measure([
    r("nmqgfg9lr4x", "quarter"),
    r("nmqgfg9lr4y", "quarter"),
    r("nmqgfg9lr4z", "quarter"),
    r("nmqgfg9lr50", "quarter"),
  ]),
  // bar 33 (index 32)
  measure([
    r("nmqgfg9lr51", "quarter"),
    r("nmqgfg9lr52", "quarter"),
    r("nmqgfg9lr53", "quarter"),
    r("nmqgfg9lr54", "quarter"),
  ]),
  // bar 34 (index 33)
  measure([
    r("nmqgfg9lr55", "quarter"),
    r("nmqgfg9lr56", "quarter"),
    r("nmqgfg9lr57", "quarter"),
    r("nmqgfg9lr58", "quarter"),
  ]),
  // bar 35 (index 34)
  measure([
    r("nmqgfg9lr59", "quarter"),
    r("nmqgfg9lr5a", "quarter"),
    r("nmqgfg9lr5b", "quarter"),
    r("nmqgfg9lr5c", "quarter"),
  ]),
  // bar 36 (index 35)
  measure([
    r("nmqgfkt6m7p", "quarter"),
    r("nmqgfkt6m7q", "quarter"),
    r("nmqgfkt6m7r", "quarter"),
    r("nmqgfkt6m7s", "quarter"),
  ]),
  // bar 37 (index 36)
  measure([
    r("nmwppb45b17", "eighth"),
    r("nmwppb45b18", "eighth"),
    r("nmwppb45b19", "eighth"),
    r("nmwppb45b1a", "eighth"),
    r("nmwppb45b1b", "eighth"),
    r("nmwppb45b1c", "eighth"),
  ]),
  // bar 38 (index 37)
  measure([
    r("nmwppbhgz3n", "eighth"),
    r("nmwppbhgz3o", "eighth"),
    r("nmwppbhgz3p", "eighth"),
    r("nmwppbhgz3q", "eighth"),
    r("nmwppbhgz3r", "eighth"),
    r("nmwppbhgz3s", "eighth"),
  ]),
  // bar 39 (index 38)
  measure([
    r("nmwppbfcw2z", "eighth"),
    r("nmwppbfcw30", "eighth"),
    r("nmwppbfcw31", "eighth"),
    r("nmwppbfcw32", "eighth"),
    r("nmwppbfcw33", "eighth"),
    r("nmwppbfcw34", "eighth"),
  ]),
  // bar 40 (index 39)
  measure([
    r("nmwppbdez2b", "eighth"),
    r("nmwppbdez2c", "eighth"),
    r("nmwppbdez2d", "eighth"),
    r("nmwppbdez2e", "eighth"),
    r("nmwppbdez2f", "eighth"),
    r("nmwppbdez2g", "eighth"),
  ]),
  // bar 41 (index 40)
  measure([
    r("nmwppeqlk73", "eighth"),
    r("nmwppewqb7n", "eighth"),
    r("nmwppf1um7t", "eighth"),
  ]),
]

// ── Tenor ──
const tenorMeasures: Measure[] = [
  // bar 1 (index 0)
  measure([
    r("nmwppeix06f", "quarter"),
    r("t0-r3", "quarter"),
  ]),
  // bar 2 (index 1)
  measure([
    r("nmwppdoqt5g", "quarter"),
    r("nmwppdoqt5h", "quarter"),
    r("nmwppdoqt5i", "quarter"),
    r("nmwppdoqt5j", "quarter"),
  ]),
  // bar 3 (index 2)
  measure([
    r("t1-r0", "quarter"),
    r("t1-r1", "quarter"),
    r("t1-r2", "quarter"),
    r("t1-r3", "quarter"),
  ]),
  // bar 4 (index 3)
  measure([
    r("t2-r0", "quarter"),
    r("t2-r1", "quarter"),
    r("t2-r2", "quarter"),
    r("t2-r3", "quarter"),
  ]),
  // bar 5 (index 4)
  measure([
    r("t3-r0", "quarter"),
    r("t3-r1", "quarter"),
    r("t3-r2", "quarter"),
    r("t3-r3", "quarter"),
  ]),
  // bar 6 (index 5)
  measure([
    r("nmwpphg5u89", "quarter"),
    r("nmwpphg5u8a", "quarter"),
    r("nmwpphg5u8b", "quarter"),
    r("nmwpphg5u8c", "quarter"),
  ]),
  // bar 7 (index 6)
  measure([
    r("nmwpphgmu8p", "quarter"),
    r("nmwpphgmu8q", "quarter"),
    r("nmwpphgmu8r", "quarter"),
    r("nmwpphgmu8s", "quarter"),
  ]),
  // bar 8 (index 7)
  measure([
    r("nmwpphhbm95", "quarter"),
    r("nmwpphhbm96", "quarter"),
    r("nmwpphhbm97", "quarter"),
    r("nmwpphhbm98", "quarter"),
  ]),
  // bar 9 (index 8)
  measure([
    r("nmwpphhfa9l", "quarter"),
    r("nmwpphhfa9m", "quarter"),
    r("nmwpphhfa9n", "quarter"),
    r("nmwpphhfa9o", "quarter"),
  ]),
  // bar 10 (index 9)
  measure([
    r("t4-r0", "quarter"),
    r("t4-r1", "quarter"),
    r("t4-r2", "quarter"),
    r("t4-r3", "quarter"),
  ]),
  // bar 11 (index 10)
  measure([
    r("t5-r0", "quarter"),
    r("t5-r1", "quarter"),
    r("t5-r2", "quarter"),
    r("t5-r3", "quarter"),
  ]),
  // bar 12 (index 11)
  measure([
    r("t6-r0", "quarter"),
    r("t6-r1", "quarter"),
    r("t6-r2", "quarter"),
    r("t6-r3", "quarter"),
  ]),
  // bar 13 (index 12)
  measure([
    r("t7-r0", "quarter"),
    r("t7-r1", "quarter"),
    r("t7-r2", "quarter"),
    r("t7-r3", "quarter"),
  ]),
  // bar 14 (index 13)
  measure([
    r("t8-r0", "quarter"),
    r("t8-r1", "quarter"),
    r("t8-r2", "quarter"),
    r("t8-r3", "quarter"),
  ]),
  // bar 15 (index 14)
  measure([
    r("t9-r0", "quarter"),
    r("t9-r1", "quarter"),
    r("t9-r2", "quarter"),
    r("t9-r3", "quarter"),
  ]),
  // bar 16 (index 15)
  measure([
    r("t10-r0", "quarter"),
    r("t10-r1", "quarter"),
    r("t10-r2", "quarter"),
    r("t10-r3", "quarter"),
  ]),
  // bar 17 (index 16)
  measure([
    r("t11-r0", "quarter"),
    r("t11-r1", "quarter"),
    r("t11-r2", "quarter"),
    r("t11-r3", "quarter"),
  ]),
  // bar 18 (index 17)
  measure([
    r("t12-r0", "quarter"),
    r("t12-r1", "quarter"),
    r("t12-r2", "quarter"),
    r("t12-r3", "quarter"),
  ]),
  // bar 19 (index 18)
  measure([
    r("t13-r0", "quarter"),
    r("t13-r1", "quarter"),
    r("t13-r2", "quarter"),
    r("t13-r3", "quarter"),
  ]),
  // bar 20 (index 19)
  measure([
    r("t14-r0", "quarter"),
    r("t14-r1", "quarter"),
    r("t14-r2", "quarter"),
    r("t14-r3", "quarter"),
  ]),
  // bar 21 (index 20)
  measure([
    r("t15-r0", "quarter"),
    r("t15-r1", "quarter"),
    r("t15-r2", "quarter"),
    r("t15-r3", "quarter"),
  ]),
  // bar 22 (index 21)
  measure([
    r("t16-r0", "quarter"),
    r("t16-r1", "quarter"),
    r("t16-r2", "quarter"),
    r("t16-r3", "quarter"),
  ]),
  // bar 23 (index 22)
  measure([
    r("t17-r0", "quarter"),
    r("t17-r1", "quarter"),
    r("t17-r2", "quarter"),
  ]),
  // bar 24 (index 23)
  measure([
    r("t18-r0", "quarter"),
    r("t18-r1", "quarter"),
    r("t18-r2", "quarter"),
    r("t18-r3", "quarter"),
  ]),
  // bar 25 (index 24)
  measure([
    r("t19-r0", "quarter"),
    r("t19-r1", "quarter"),
    r("t19-r2", "quarter"),
    r("t19-r3", "quarter"),
  ]),
  // bar 26 (index 25)
  measure([
    r("t20-r0", "quarter"),
    r("t20-r1", "quarter"),
    r("t20-r2", "quarter"),
    r("t20-r3", "quarter"),
  ]),
  // bar 27 (index 26)
  measure([
    r("nmqgfg9lr5d", "quarter"),
    r("nmqgfg9lr5e", "quarter"),
    r("nmqgfg9lr5f", "quarter"),
    r("nmqgfg9lr5g", "quarter"),
  ]),
  // bar 28 (index 27)
  measure([
    r("nmqgfi6dd7d", "quarter"),
    r("nmqgfi6dd7e", "quarter"),
    r("nmqgfi6dd7f", "quarter"),
    r("nmqgfi6dd7g", "quarter"),
  ]),
  // Bars 29–32: Tenor + Bass written on one staff, the way a MuseScore import arrives.
  // Fixture for Extract divisi (spec §3.14) and the post-import hint (§3.19).
  // Tests: src/model/mutations/divisi-extraction.test.ts ("demo score").
  // - bar 29: a split note sustained by a dot, and a 3-line note (only line 3 moves)
  // - bar 30: an unsplit unison (4) between split notes, and a split note held over the barline
  // - bar 31–32: a solo phrase (1 7 | 1), never copied
  // - bar 32 beat 4: Bass already sings here, so this split is skipped
  // bar 29 (index 28)
  measure([
    n("nmqgfg9lr5h", 3, "quarter", { divisi: [dp(1)] }),
    d("dvx-t29-dot", "eighth"),
    n("dvx-t29-2", 3, "eighth", { divisi: [dp(1)] }),
    n("nmqgfg9lr5j", 4, "quarter", { divisi: [dp(2)] }),
    n("nmqgfg9lr5k", 5, "quarter", { divisi: [dp(3), dp(1)] }),
  ]),
  // bar 30 (index 29)
  measure([
    n("nmqgfg9lr5l", 5, "quarter", { divisi: [dp(3)] }),
    n("nmqgfg9lr5m", 4, "quarter"),
    n("nmqgfg9lr5n", 3, "quarter", { divisi: [dp(1)] }),
    n("nmqgfg9lr5o", 2, "quarter", { divisi: [dp(7, -1)] }),
  ]),
  // bar 31 (index 30)
  measure([
    d("nmqgfg9lr5p", "quarter"),
    r("nmqgfg9lr5q", "quarter"),
    n("nmqgfg9lr5r", 1, "quarter"),
    n("nmqgfg9lr5s", 7, "quarter", { octave: -1 }),
  ]),
  // bar 32 (index 31)
  measure([
    n("nmqgfg9lr5t", 1, "quarter"),
    r("nmqgfg9lr5u", "quarter"),
    n("nmqgfg9lr5v", 3, "quarter", { divisi: [dp(1)] }),
    n("nmqgfg9lr5w", 2, "quarter", { divisi: [dp(7, -1)] }),
  ]),
  // bar 33 (index 32)
  measure([
    r("nmqgfg9lr5x", "quarter"),
    r("nmqgfg9lr5y", "quarter"),
    r("nmqgfg9lr5z", "quarter"),
    r("nmqgfg9lr60", "quarter"),
  ]),
  // bar 34 (index 33)
  measure([
    r("nmqgfg9lr61", "quarter"),
    r("nmqgfg9lr62", "quarter"),
    r("nmqgfg9lr63", "quarter"),
    r("nmqgfg9lr64", "quarter"),
  ]),
  // bar 35 (index 34)
  measure([
    r("nmqgfg9lr65", "quarter"),
    r("nmqgfg9lr66", "quarter"),
    r("nmqgfg9lr67", "quarter"),
    r("nmqgfg9lr68", "quarter"),
  ]),
  // bar 36 (index 35)
  measure([
    r("nmqgfkt6m7t", "quarter"),
    r("nmqgfkt6m7u", "quarter"),
    r("nmqgfkt6m7v", "quarter"),
    r("nmqgfkt6m7w", "quarter"),
  ]),
  // bar 37 (index 36)
  measure([
    r("nmwppb50u1d", "eighth"),
    r("nmwppb50u1e", "eighth"),
    r("nmwppb50u1f", "eighth"),
    r("nmwppb50u1g", "eighth"),
    r("nmwppb50u1h", "eighth"),
    r("nmwppb50v1i", "eighth"),
  ]),
  // bar 38 (index 37)
  measure([
    r("nmwppbhgz3t", "eighth"),
    r("nmwppbhgz3u", "eighth"),
    r("nmwppbhgz3v", "eighth"),
    r("nmwppbhgz3w", "eighth"),
    r("nmwppbhgz3x", "eighth"),
    r("nmwppbhgz3y", "eighth"),
  ]),
  // bar 39 (index 38)
  measure([
    r("nmwppbfcw35", "eighth"),
    r("nmwppbfcw36", "eighth"),
    r("nmwppbfcw37", "eighth"),
    r("nmwppbfcw38", "eighth"),
    r("nmwppbfcw39", "eighth"),
    r("nmwppbfcw3a", "eighth"),
  ]),
  // bar 40 (index 39)
  measure([
    r("nmwppbdez2h", "eighth"),
    r("nmwppbdez2i", "eighth"),
    r("nmwppbdez2j", "eighth"),
    r("nmwppbdez2k", "eighth"),
    r("nmwppbdez2l", "eighth"),
    r("nmwppbdez2m", "eighth"),
  ]),
  // bar 41 (index 40)
  measure([
    r("nmwppeqlk79", "eighth"),
    r("nmwppewqb7o", "eighth"),
    r("nmwppf2cd7v", "eighth"),
  ]),
]

// ── Bass ──
const bassMeasures: Measure[] = [
  // bar 1 (index 0)
  measure([
    r("nmwppeix06g", "quarter"),
    r("b0-r3", "quarter"),
  ]),
  // bar 2 (index 1)
  measure([
    r("nmwppdoqt5k", "quarter"),
    r("nmwppdoqt5l", "quarter"),
    r("nmwppdoqt5m", "quarter"),
    r("nmwppdoqt5n", "quarter"),
  ]),
  // bar 3 (index 2)
  measure([
    r("b1-r0", "quarter"),
    r("b1-r1", "quarter"),
    r("b1-r2", "quarter"),
    r("b1-r3", "quarter"),
  ]),
  // bar 4 (index 3)
  measure([
    r("b2-r0", "quarter"),
    r("b2-r1", "quarter"),
    r("b2-r2", "quarter"),
    r("b2-r3", "quarter"),
  ]),
  // bar 5 (index 4)
  measure([
    r("b3-r0", "quarter"),
    r("b3-r1", "quarter"),
    r("b3-r2", "quarter"),
    r("b3-r3", "quarter"),
  ]),
  // bar 6 (index 5)
  measure([
    r("nmwpphg5u8d", "quarter"),
    r("nmwpphg5u8e", "quarter"),
    r("nmwpphg5u8f", "quarter"),
    r("nmwpphg5u8g", "quarter"),
  ]),
  // bar 7 (index 6)
  measure([
    r("nmwpphgmu8t", "quarter"),
    r("nmwpphgmu8u", "quarter"),
    r("nmwpphgmu8v", "quarter"),
    r("nmwpphgmu8w", "quarter"),
  ]),
  // bar 8 (index 7)
  measure([
    r("nmwpphhbm99", "quarter"),
    r("nmwpphhbm9a", "quarter"),
    r("nmwpphhbm9b", "quarter"),
    r("nmwpphhbm9c", "quarter"),
  ]),
  // bar 9 (index 8)
  measure([
    r("nmwpphhfa9p", "quarter"),
    r("nmwpphhfa9q", "quarter"),
    r("nmwpphhfa9r", "quarter"),
    r("nmwpphhfa9s", "quarter"),
  ]),
  // bar 10 (index 9)
  measure([
    r("b4-r0", "quarter"),
    r("b4-r1", "quarter"),
    r("b4-r2", "quarter"),
    r("b4-r3", "quarter"),
  ]),
  // bar 11 (index 10)
  measure([
    r("b5-r0", "quarter"),
    r("b5-r1", "quarter"),
    r("b5-r2", "quarter"),
    r("b5-r3", "quarter"),
  ]),
  // bar 12 (index 11)
  measure([
    r("b6-r0", "quarter"),
    r("b6-r1", "quarter"),
    r("b6-r2", "quarter"),
    r("b6-r3", "quarter"),
  ]),
  // bar 13 (index 12)
  measure([
    r("b7-r0", "quarter"),
    r("b7-r1", "quarter"),
    r("b7-r2", "quarter"),
    r("b7-r3", "quarter"),
  ]),
  // bar 14 (index 13)
  measure([
    r("b8-r0", "quarter"),
    r("b8-r1", "quarter"),
    r("b8-r2", "quarter"),
    r("b8-r3", "quarter"),
  ]),
  // bar 15 (index 14)
  measure([
    r("b9-r0", "quarter"),
    r("b9-r1", "quarter"),
    r("b9-r2", "quarter"),
    r("b9-r3", "quarter"),
  ]),
  // bar 16 (index 15)
  measure([
    r("b10-r0", "quarter"),
    r("b10-r1", "quarter"),
    r("b10-r2", "quarter"),
    r("b10-r3", "quarter"),
  ]),
  // bar 17 (index 16)
  measure([
    r("b11-r0", "quarter"),
    r("b11-r1", "quarter"),
    r("b11-r2", "quarter"),
    r("b11-r3", "quarter"),
  ]),
  // bar 18 (index 17)
  measure([
    r("b12-r0", "quarter"),
    r("b12-r1", "quarter"),
    r("b12-r2", "quarter"),
    r("b12-r3", "quarter"),
  ]),
  // bar 19 (index 18)
  measure([
    r("b13-r0", "quarter"),
    r("b13-r1", "quarter"),
    r("b13-r2", "quarter"),
    r("b13-r3", "quarter"),
  ]),
  // bar 20 (index 19)
  measure([
    r("b14-r0", "quarter"),
    r("b14-r1", "quarter"),
    r("b14-r2", "quarter"),
    r("b14-r3", "quarter"),
  ]),
  // bar 21 (index 20)
  measure([
    r("b15-r0", "quarter"),
    r("b15-r1", "quarter"),
    r("b15-r2", "quarter"),
    r("b15-r3", "quarter"),
  ]),
  // bar 22 (index 21)
  measure([
    r("b16-r0", "quarter"),
    r("b16-r1", "quarter"),
    r("b16-r2", "quarter"),
    r("b16-r3", "quarter"),
  ]),
  // bar 23 (index 22)
  measure([
    r("b17-r0", "quarter"),
    r("b17-r1", "quarter"),
    r("b17-r2", "quarter"),
  ]),
  // bar 24 (index 23)
  measure([
    r("b18-r0", "quarter"),
    r("b18-r1", "quarter"),
    r("b18-r2", "quarter"),
    r("b18-r3", "quarter"),
  ]),
  // bar 25 (index 24)
  measure([
    r("b19-r0", "quarter"),
    r("b19-r1", "quarter"),
    r("b19-r2", "quarter"),
    r("b19-r3", "quarter"),
  ]),
  // bar 26 (index 25)
  measure([
    r("b20-r0", "quarter"),
    r("b20-r1", "quarter"),
    r("b20-r2", "quarter"),
    r("b20-r3", "quarter"),
  ]),
  // bar 27 (index 26)
  measure([
    r("nmqgfg9lr69", "quarter"),
    r("nmqgfg9lr6a", "quarter"),
    r("nmqgfg9lr6b", "quarter"),
    r("nmqgfg9lr6c", "quarter"),
  ]),
  // bar 28 (index 27)
  measure([
    r("nmqgfi6dd7h", "quarter"),
    r("nmqgfi6dd7i", "quarter"),
    r("nmqgfi6dd7j", "quarter"),
    r("nmqgfi6dd7k", "quarter"),
  ]),
  // bar 29 (index 28)
  measure([
    r("nmqgfg9lr6d", "quarter"),
    r("nmqgfg9lr6e", "quarter"),
    r("nmqgfg9lr6f", "quarter"),
    r("nmqgfg9lr6g", "quarter"),
  ]),
  // bar 30 (index 29)
  measure([
    r("nmqgfg9lr6h", "quarter"),
    r("nmqgfg9lr6i", "quarter"),
    r("nmqgfg9lr6j", "quarter"),
    r("nmqgfg9lr6k", "quarter"),
  ]),
  // bar 31 (index 30)
  measure([
    r("nmqgfg9lr6l", "quarter"),
    r("nmqgfg9lr6m", "quarter"),
    r("nmqgfg9lr6n", "quarter"),
    r("nmqgfg9lr6o", "quarter"),
  ]),
  // bar 32 (index 31) — beat 4 blocks Tenor's last split (see the Tenor comment at bar 29)
  measure([
    r("nmqgfg9lr6p", "quarter"),
    r("nmqgfg9lr6q", "quarter"),
    r("nmqgfg9lr6r", "quarter"),
    n("nmqgfg9lr6s", 5, "quarter", { octave: -1 }),
  ]),
  // bar 33 (index 32)
  measure([
    r("nmqgfg9lr6t", "quarter"),
    r("nmqgfg9lr6u", "quarter"),
    r("nmqgfg9lr6v", "quarter"),
    r("nmqgfg9lr6w", "quarter"),
  ]),
  // bar 34 (index 33)
  measure([
    r("nmqgfg9lr6x", "quarter"),
    r("nmqgfg9lr6y", "quarter"),
    r("nmqgfg9lr6z", "quarter"),
    r("nmqgfg9lr70", "quarter"),
  ]),
  // bar 35 (index 34)
  measure([
    r("nmqgfg9lr71", "quarter"),
    r("nmqgfg9lr72", "quarter"),
    r("nmqgfg9lr73", "quarter"),
    r("nmqgfg9lr74", "quarter"),
  ]),
  // bar 36 (index 35)
  measure([
    r("nmqgfkt6m7x", "quarter"),
    r("nmqgfkt6m7y", "quarter"),
    r("nmqgfkt6m7z", "quarter"),
    r("nmqgfkt6m80", "quarter"),
  ]),
  // bar 37 (index 36)
  measure([
    r("nmwppb5tt1j", "eighth"),
    r("nmwppb5tt1k", "eighth"),
    r("nmwppb5tt1l", "eighth"),
    r("nmwppb5tu1m", "eighth"),
    r("nmwppb5tu1n", "eighth"),
    r("nmwppb5tu1o", "eighth"),
  ]),
  // bar 38 (index 37)
  measure([
    r("nmwppbhgz3z", "eighth"),
    r("nmwppbhgz40", "eighth"),
    r("nmwppbhgz41", "eighth"),
    r("nmwppbhgz42", "eighth"),
    r("nmwppbhgz43", "eighth"),
    r("nmwppbhgz44", "eighth"),
  ]),
  // bar 39 (index 38)
  measure([
    r("nmwppbfcw3b", "eighth"),
    r("nmwppbfcw3c", "eighth"),
    r("nmwppbfcw3d", "eighth"),
    r("nmwppbfcw3e", "eighth"),
    r("nmwppbfcw3f", "eighth"),
    r("nmwppbfcw3g", "eighth"),
  ]),
  // bar 40 (index 39)
  measure([
    r("nmwppbdez2n", "eighth"),
    r("nmwppbdez2o", "eighth"),
    r("nmwppbdez2p", "eighth"),
    r("nmwppbdez2q", "eighth"),
    r("nmwppbdez2r", "eighth"),
    r("nmwppbdez2s", "eighth"),
  ]),
  // bar 41 (index 40)
  measure([
    r("nmwppeqlk7f", "eighth"),
    r("nmwppewqb7p", "eighth"),
    r("nmwppf2xc7x", "eighth"),
  ]),
]

const sopranoLyrics: LyricLine[] = [
  {
    "verseNumber": 1,
    "syllables": {
      "s4-1": {
        "text": "re",
        "connector": "hyphen"
      },
      "s4-2": {
        "text": "mi",
        "connector": "hyphen"
      },
      "s4-3": {
        "text": "fa",
        "connector": "none"
      },
      "s5-0": {
        "text": "so",
        "connector": "hyphen"
      },
      "s6-0": {
        "text": "la",
        "connector": "hyphen"
      },
      "s6-3": {
        "text": ".",
        "connector": "none"
      },
      "s7-2": {
        "text": "si",
        "connector": "none"
      },
      "s7-3": {
        "text": "do",
        "connector": "none"
      },
      "mmqgfmn5y30": {
        "text": "a",
        "connector": "hyphen"
      },
      "mmqgfh2mi6": {
        "text": "ku",
        "connector": "hyphen"
      },
      "mmqgfh7x8a": {
        "text": "a",
        "connector": "hyphen"
      },
      "mmqgfhbj6b": {
        "text": "da",
        "connector": "hyphen"
      },
      "mmqgfhc84c": {
        "text": "lah",
        "connector": "none"
      },
      "mmqgfhgwjd": {
        "text": "a",
        "connector": "hyphen"
      },
      "mmqgfho91l": {
        "text": "nak",
        "connector": "none"
      },
      "mmqgfhsjim": {
        "text": "gem",
        "connector": "hyphen"
      },
      "mmqgfhv3tq": {
        "text": "ba",
        "connector": "hyphen"
      },
      "mmqgfhytsr": {
        "text": "la",
        "connector": "extend"
      },
      "mmqgfi04rs": {
        "text": "",
        "connector": "extend"
      },
      "mmqgfic9tt": {
        "text": "se",
        "connector": "hyphen"
      },
      "mmqgfiezzu": {
        "text": "la",
        "connector": "hyphen"
      },
      "mmqgfii4xy": {
        "text": "lu",
        "connector": "none"
      },
      "mmqgfixnoz": {
        "text": "ri",
        "connector": "hyphen"
      },
      "mmqgfiyir10": {
        "text": "ang",
        "connector": "none"
      },
      "mmqgfj4ft12": {
        "text": "ser",
        "connector": "hyphen"
      },
      "mmqgfj6ts16": {
        "text": "ta",
        "connector": "none"
      },
      "mmqgfja7x17": {
        "text": "gem",
        "connector": "hyphen"
      },
      "mmqgfjdn71b": {
        "text": "bi",
        "connector": "hyphen"
      },
      "mmqgfjg871f": {
        "text": "ra",
        "connector": "extend"
      },
      "mmqgfjg871g": {
        "text": "",
        "connector": "extend"
      },
      "mmqgfjn0f1k": {
        "text": "ka",
        "connector": "hyphen"
      },
      "mmqgfk1vs1n": {
        "text": "re",
        "connector": "hyphen"
      },
      "mmqgfk5z01s": {
        "text": "na",
        "connector": "none"
      },
      "mmqgfk8ob1t": {
        "text": "a",
        "connector": "hyphen"
      },
      "mmqgfkcle1u": {
        "text": "ku",
        "connector": "none"
      },
      "mmqgfkhew1v": {
        "text": "ra",
        "connector": "hyphen"
      },
      "mmqgfkkmi1z": {
        "text": "jin",
        "connector": "none"
      },
      "mmqgfkmio20": {
        "text": "be",
        "connector": "hyphen"
      },
      "mmqgfkpws24": {
        "text": "ker",
        "connector": "hyphen"
      },
      "mmqgfkrlf28": {
        "text": "ja",
        "connector": "extend"
      },
      "mmqgfkrlf29": {
        "text": "",
        "connector": "extend"
      },
      "mmqgflarg2m": {
        "text": "tak",
        "connector": "none"
      },
      "mmqgfl0a92f": {
        "text": "per",
        "connector": "hyphen"
      },
      "mmqgfldhe2n": {
        "text": "nah",
        "connector": "none"
      },
      "mmqgflfg02o": {
        "text": "ma",
        "connector": "hyphen"
      },
      "mmqgflfuj2p": {
        "text": "las",
        "connector": "none"
      },
      "mmqgflmax2t": {
        "text": "a",
        "connector": "hyphen"
      },
      "mmqgflmft2v": {
        "text": "tau",
        "connector": "hyphen"
      },
      "mmqgflmtm2w": {
        "text": "pun",
        "connector": "none"
      },
      "mmqgfloox2x": {
        "text": "le",
        "connector": "hyphen"
      },
      "mmqgfloyp2y": {
        "text": "lah",
        "connector": "hyphen"
      },
      "mmqgflpc42z": {
        "text": "h",
        "connector": "none"
      },
      "nmwppdoqt58": {
        "text": "In",
        "connector": "hyphen"
      },
      "nmwppdoqt59": {
        "text": "do",
        "connector": "hyphen"
      },
      "nmwppdoqt5a": {
        "text": "ne",
        "connector": "hyphen"
      },
      "nmwppdoqt5b": {
        "text": "sia",
        "connector": "none"
      }
    }
  },
  {
    "verseNumber": 2,
    "syllables": {
      "mmqgfmn5y30": {
        "text": "pa",
        "connector": "hyphen"
      },
      "mmqgfh2mi6": {
        "text": "da",
        "connector": "hyphen"
      },
      "mmqgfh7x8a": {
        "text": "mu",
        "connector": "none"
      },
      "mmqgfhbj6b": {
        "text": "ne",
        "connector": "hyphen"
      },
      "mmqgfhc84c": {
        "text": "g'ri",
        "connector": "none"
      },
      "mmqgfhgwjd": {
        "text": "ka",
        "connector": "hyphen"
      },
      "mmqgfho91l": {
        "text": "mi",
        "connector": "none"
      },
      "mmqgfhsjim": {
        "text": "ber",
        "connector": "hyphen"
      },
      "mmqgfhv3tq": {
        "text": "jan",
        "connector": "hyphen"
      },
      "mmqgfhytsr": {
        "text": "ji",
        "connector": "extend"
      },
      "mmqgfi04rs": {
        "text": "",
        "connector": "extend"
      },
      "mmqgfic9tt": {
        "text": "pa",
        "connector": "hyphen"
      },
      "mmqgfiezzu": {
        "text": "da",
        "connector": "hyphen"
      },
      "mmqgfii4xy": {
        "text": "mu",
        "connector": "none"
      },
      "mmqgfixnoz": {
        "text": "ne",
        "connector": "hyphen"
      },
      "mmqgfiyir10": {
        "text": "'gri",
        "connector": "none"
      },
      "mmqgfj4ft12": {
        "text": "ka",
        "connector": "hyphen"
      },
      "mmqgfj6ts16": {
        "text": "mi",
        "connector": "none"
      },
      "mmqgfja7x17": {
        "text": "ber",
        "connector": "hyphen"
      },
      "mmqgfjdn71b": {
        "text": "bak",
        "connector": "hyphen"
      },
      "mmqgfjg871f": {
        "text": "ti",
        "connector": "extend"
      },
      "mmqgfjg871g": {
        "text": "",
        "connector": "extend"
      },
      "mmqgfjn0f1k": {
        "text": "pa",
        "connector": "hyphen"
      },
      "mmqgfk1vs1n": {
        "text": "da",
        "connector": "hyphen"
      },
      "mmqgfk5z01s": {
        "text": "mu",
        "connector": "none"
      },
      "mmqgfk8ob1t": {
        "text": "ne",
        "connector": "hyphen"
      },
      "mmqgfkcle1u": {
        "text": "'gri",
        "connector": "none"
      },
      "mmqgfkhew1v": {
        "text": "ka",
        "connector": "hyphen"
      },
      "mmqgfkkmi1z": {
        "text": "mi",
        "connector": "none"
      },
      "mmqgfkmio20": {
        "text": "ber",
        "connector": "hyphen"
      },
      "mmqgfkpws24": {
        "text": "jan",
        "connector": "hyphen"
      },
      "mmqgfkrlf28": {
        "text": "ji",
        "connector": "extend"
      },
      "mmqgfkrlf29": {
        "text": "",
        "connector": "extend"
      },
      "mmqgflarg2m": {
        "text": "ba",
        "connector": "hyphen"
      },
      "mmqgfl0a92f": {
        "text": "gi",
        "connector": "hyphen"
      },
      "mmqgfldhe2n": {
        "text": "mu",
        "connector": "none"
      },
      "mmqgflfg02o": {
        "text": "ne",
        "connector": "hyphen"
      },
      "mmqgflfuj2p": {
        "text": "'gri",
        "connector": "none"
      },
      "mmqgflmax2t": {
        "text": "ji",
        "connector": "hyphen"
      },
      "mmqgflmft2v": {
        "text": "wa",
        "connector": "hyphen"
      },
      "mmqgflmtm2w": {
        "text": "ra",
        "connector": "hyphen"
      },
      "mmqgfloox2x": {
        "text": "ga",
        "connector": "none"
      },
      "mmqgfloyp2y": {
        "text": "ka",
        "connector": "hyphen"
      },
      "mmqgflpc42z": {
        "text": "mi.",
        "connector": "none"
      }
    }
  }
]

const altoLyrics: LyricLine[] = [
  {
    "verseNumber": 1,
    "syllables": {
      "a6-0": {
        "text": "A",
        "connector": "hyphen"
      },
      "a7-2": {
        "text": "ku",
        "connector": "none"
      },
      "a7-3": {
        "text": "a",
        "connector": "hyphen"
      },
      "a8-0": {
        "text": "da",
        "connector": "hyphen"
      },
      "a9-0": {
        "text": "lah",
        "connector": "none"
      },
      "a9-3": {
        "text": "a",
        "connector": "hyphen"
      },
      "a9-4": {
        "text": "nak",
        "connector": "none"
      },
      "a9-5": {
        "text": "gem",
        "connector": "hyphen"
      },
      "a9-6": {
        "text": "ba",
        "connector": "hyphen"
      },
      "a9-7": {
        "text": "la",
        "connector": "none"
      },
      "a9-8": {
        "text": "se",
        "connector": "hyphen"
      },
      "a10-0": {
        "text": "la",
        "connector": "hyphen"
      },
      "a10-1": {
        "text": "lu",
        "connector": "extend"
      },
      "a10-2": {
        "text": "",
        "connector": "extend"
      },
      "a10-3": {
        "text": "ri",
        "connector": "hyphen"
      },
      "a10-4": {
        "text": "ang",
        "connector": "none"
      },
      "a10-5": {
        "text": "ser",
        "connector": "hyphen"
      },
      "a10-6": {
        "text": "ta",
        "connector": "none"
      },
      "a10-7": {
        "text": "gemm",
        "connector": "hyphen"
      },
      "a10-8": {
        "text": "bi",
        "connector": "hyphen"
      },
      "a11-0": {
        "text": "ra",
        "connector": "extend"
      },
      "a11-1": {
        "text": "aa",
        "connector": "extend"
      },
      "a11-2": {
        "text": "aa",
        "connector": "extend"
      },
      "a11-3": {
        "text": "",
        "connector": "extend"
      },
      "a11-4": {
        "text": "",
        "connector": "extend"
      },
      "nmqgfg9lr5b": {
        "text": "test",
        "connector": "none"
      }
    }
  }
]

const tenorLyrics: LyricLine[] = [
  {
    "verseNumber": 1,
    "syllables": {
      "nmqgfg9lr67": {
        "text": "test",
        "connector": "none"
      }
    }
  }
]

const bassLyrics: LyricLine[] = [
  {
    "verseNumber": 1,
    "syllables": {
      "nmqgfg9lr73": {
        "text": "test",
        "connector": "none"
      }
    }
  }
]

const annotations: Annotation[] = [
  {
    "id": "ann-mf-5",
    "partId": "part-soprano",
    "measureIndex": 10,
    "noteId": "s5-0",
    "endNoteId": null,
    "type": "dynamic",
    "value": "mf",
    "italic": false
  },
  {
    "id": "ann-f-13",
    "partId": "part-soprano",
    "measureIndex": 18,
    "noteId": "s13-0",
    "endNoteId": null,
    "type": "dynamic",
    "value": "f",
    "italic": false
  },
  {
    "id": "ann-cresc",
    "partId": "part-alto",
    "measureIndex": 12,
    "noteId": "a7-0",
    "endNoteId": null,
    "type": "text",
    "value": "cresc.",
    "italic": true
  },
  {
    "id": "ann-rit",
    "partId": null,
    "measureIndex": 19,
    "noteId": "s14-0",
    "endNoteId": null,
    "type": "text",
    "value": "rit.",
    "italic": true
  },
  {
    "id": "mmqn58ddw1",
    "partId": "part-soprano",
    "measureIndex": 14,
    "noteId": "s9-0",
    "endNoteId": null,
    "type": "modulationCue",
    "value": "[1#=1]",
    "italic": false
  },
  {
    "id": "mmqn5esipf",
    "partId": "part-soprano",
    "measureIndex": 11,
    "noteId": "s6-0",
    "endNoteId": null,
    "type": "dynamic",
    "value": "f",
    "italic": false
  },
  {
    "id": "mmqn5evxtg",
    "partId": null,
    "measureIndex": 11,
    "noteId": "s6-0",
    "endNoteId": null,
    "type": "tempoChange",
    "value": "120",
    "italic": false
  },
  {
    "id": "mmqngftby3",
    "partId": "part-soprano",
    "measureIndex": 9,
    "noteId": "s4-0",
    "endNoteId": null,
    "type": "dynamic",
    "value": "mf",
    "italic": false
  },
  {
    "id": "mmqngfv6n4",
    "partId": null,
    "measureIndex": 9,
    "noteId": "s4-0",
    "endNoteId": null,
    "type": "dynamic",
    "value": "ff",
    "italic": false
  },
  {
    "id": "mmqngg0sa5",
    "partId": "part-soprano",
    "measureIndex": 13,
    "noteId": "s8-0",
    "endNoteId": null,
    "type": "dynamic",
    "value": "mf",
    "italic": false
  },
  {
    "id": "mmqngg2sa6",
    "partId": null,
    "measureIndex": 13,
    "noteId": "s8-0",
    "endNoteId": null,
    "type": "text",
    "value": "cresc.",
    "italic": false
  },
  {
    "id": "mmqni475p1",
    "partId": "part-soprano",
    "measureIndex": 17,
    "noteId": "s12-2",
    "endNoteId": null,
    "type": "dynamic",
    "value": "sfz",
    "italic": false
  },
  {
    "id": "mmqni49lf2",
    "partId": "part-soprano",
    "measureIndex": 17,
    "noteId": "s12-2",
    "endNoteId": null,
    "type": "text",
    "value": "cresc.",
    "italic": false
  },
  {
    "id": "mmqni4b0k3",
    "partId": "part-soprano",
    "measureIndex": 17,
    "noteId": "s12-2",
    "endNoteId": null,
    "type": "modulationCue",
    "value": "[1=7]",
    "italic": false
  },
  {
    "id": "mmqni4bx74",
    "partId": "part-soprano",
    "measureIndex": 17,
    "noteId": "s12-2",
    "endNoteId": null,
    "type": "tempoChange",
    "value": "120",
    "italic": false
  },
  {
    "id": "mmqnkm16m5",
    "partId": null,
    "measureIndex": 19,
    "noteId": "s14-0",
    "endNoteId": null,
    "type": "dynamic",
    "value": "mf",
    "italic": false
  },
  {
    "id": "mmqnkm5n66",
    "partId": null,
    "measureIndex": 19,
    "noteId": "s14-0",
    "endNoteId": null,
    "type": "text",
    "value": "cresc.",
    "italic": false
  },
  {
    "id": "mmqnknpg47",
    "partId": null,
    "measureIndex": 21,
    "noteId": "nmqnkaoly9",
    "endNoteId": null,
    "type": "dynamic",
    "value": "pp",
    "italic": false
  },
  {
    "id": "mmqnknr388",
    "partId": null,
    "measureIndex": 21,
    "noteId": "nmqnkaoly9",
    "endNoteId": null,
    "type": "text",
    "value": "cresc.",
    "italic": false
  },
  {
    "id": "mmqnknrn89",
    "partId": null,
    "measureIndex": 21,
    "noteId": "nmqnkaoly9",
    "endNoteId": null,
    "type": "modulationCue",
    "value": "[1=7]",
    "italic": false
  },
  {
    "id": "mmqnkns44a",
    "partId": null,
    "measureIndex": 21,
    "noteId": "nmqnkaoly9",
    "endNoteId": null,
    "type": "tempoChange",
    "value": "120",
    "italic": false
  },
  {
    "id": "mmqnl2wfub",
    "partId": "part-soprano",
    "measureIndex": 20,
    "noteId": "nmqnkao711",
    "endNoteId": null,
    "type": "dynamic",
    "value": "mp",
    "italic": false
  },
  {
    "id": "ann-bagimu-sys",
    "partId": null,
    "measureIndex": 26,
    "noteId": null,
    "endNoteId": null,
    "type": "text",
    "value": "a tempo",
    "italic": true
  },
  {
    "id": "ann-tenor-mf",
    "partId": "part-tenor",
    "measureIndex": 26,
    "noteId": null,
    "endNoteId": null,
    "type": "dynamic",
    "value": "mf",
    "italic": false
  },
  {
    "id": "ann-bass-div",
    "partId": "part-bass",
    "measureIndex": 28,
    "noteId": null,
    "endNoteId": null,
    "type": "text",
    "value": "div.",
    "italic": true
  },
  {
    "id": "nmwppc7sb45",
    "partId": null,
    "measureIndex": 39,
    "noteId": null,
    "endNoteId": null,
    "type": "navigation",
    "value": "D.S. al Coda",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppcefn46",
    "partId": null,
    "measureIndex": 14,
    "noteId": null,
    "endNoteId": null,
    "type": "navigation",
    "value": "segno",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppcji347",
    "partId": null,
    "measureIndex": 25,
    "noteId": null,
    "endNoteId": null,
    "type": "navigation",
    "value": "To Coda",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppcv5g48",
    "partId": "part-soprano",
    "measureIndex": 18,
    "noteId": "s13-0",
    "endNoteId": "s13-7",
    "type": "hairpin",
    "value": "cresc",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppcy0349",
    "partId": "part-alto",
    "measureIndex": 18,
    "noteId": "a13-0",
    "endNoteId": "a13-7",
    "type": "hairpin",
    "value": "cresc",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppd3ck4a",
    "partId": "part-soprano",
    "measureIndex": 19,
    "noteId": "s14-0",
    "endNoteId": "s14-2",
    "type": "hairpin",
    "value": "dim",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppd6hj4b",
    "partId": "part-alto",
    "measureIndex": 19,
    "noteId": "a14-0",
    "endNoteId": "a14-2",
    "type": "hairpin",
    "value": "dim",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppdoqt5o",
    "partId": "part-soprano",
    "measureIndex": 1,
    "noteId": "nmwppdoqt58",
    "endNoteId": null,
    "type": "dynamic",
    "value": "p",
    "italic": false
  },
  {
    "id": "nmwppdoqt5p",
    "partId": "part-soprano",
    "measureIndex": 1,
    "noteId": "nmwppdoqt5a",
    "endNoteId": null,
    "type": "dynamic",
    "value": "mf",
    "italic": false
  },
  {
    "id": "nmwppdv3d5r",
    "partId": null,
    "measureIndex": 1,
    "noteId": "nmwppdoqt58",
    "endNoteId": null,
    "type": "text",
    "value": "unis.",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppdwt85s",
    "partId": null,
    "measureIndex": 1,
    "noteId": "nmwppdoqt5a",
    "endNoteId": null,
    "type": "dynamic",
    "value": "sfz",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppiu589t",
    "partId": null,
    "measureIndex": 2,
    "noteId": null,
    "endNoteId": null,
    "type": "rehearsal",
    "value": "A",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppiy3r9u",
    "partId": null,
    "measureIndex": 14,
    "noteId": null,
    "endNoteId": null,
    "type": "rehearsal",
    "value": "B",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppj1uz9v",
    "partId": null,
    "measureIndex": 26,
    "noteId": null,
    "endNoteId": null,
    "type": "rehearsal",
    "value": "C",
    "italic": false,
    "bold": false
  },
  {
    "id": "nmwppj4219w",
    "partId": null,
    "measureIndex": 36,
    "noteId": null,
    "endNoteId": null,
    "type": "rehearsal",
    "value": "D",
    "italic": false,
    "bold": false
  },
  // Added for coverage (not yet in the sample files): every navigation mark, bold text.
  { "id": "ann-nav-extra-coda", "partId": null, "measureIndex": 31, "noteId": null, "endNoteId": null, "type": "navigation", "value": "coda", "italic": false, "bold": false },
  { "id": "ann-nav-extra-ds-fine", "partId": null, "measureIndex": 33, "noteId": null, "endNoteId": null, "type": "navigation", "value": "D.S. al Fine", "italic": false, "bold": false },
  { "id": "ann-nav-extra-dc-coda", "partId": null, "measureIndex": 34, "noteId": null, "endNoteId": null, "type": "navigation", "value": "D.C. al Coda", "italic": false, "bold": false },
  { "id": "ann-nav-extra-dc-fine", "partId": null, "measureIndex": 37, "noteId": null, "endNoteId": null, "type": "navigation", "value": "D.C. al Fine", "italic": false, "bold": false },
  { "id": "ann-nav-extra-fine", "partId": null, "measureIndex": 38, "noteId": null, "endNoteId": null, "type": "navigation", "value": "Fine", "italic": false, "bold": false },
  { "id": "ann-text-bold", "partId": null, "measureIndex": 27, "noteId": null, "endNoteId": null, "type": "text", "value": "dolce", "italic": false, "bold": true }
]

const slurs: Slur[] = [
  {
    "id": "slur-1",
    "partId": "part-soprano",
    "startNoteId": "s1-0",
    "endNoteId": "s1-7",
    "direction": "above"
  },
  {
    "id": "mmqnmvovk4",
    "partId": "part-alto",
    "startNoteId": "a11-0",
    "endNoteId": "a12-2",
    "direction": "above"
  },
  {
    "id": "slur-bagimu-s23",
    "partId": "part-soprano",
    "startNoteId": "mmqgfmn5y30",
    "endNoteId": "mmqgfhytsr",
    "direction": "above"
  },
  {
    "id": "nmwppfkcp7y",
    "partId": "part-soprano",
    "startNoteId": "s1-1",
    "endNoteId": "s1-6",
    "direction": "below"
  },
  {
    "id": "nmwppfm3u7z",
    "partId": "part-alto",
    "startNoteId": "a1-1",
    "endNoteId": "a1-6",
    "direction": "below"
  },
  {
    "id": "nmwppfn8t80",
    "partId": "part-alto",
    "startNoteId": "a1-0",
    "endNoteId": "a1-7",
    "direction": "above"
  }
]

const voltas: Score["voltas"] = [
  {
    "id": "nmwpp9w7vi",
    "startIndex": 28,
    "endIndex": 29,
    "text": "1."
  },
  {
    "id": "nmwpp9zzoj",
    "startIndex": 30,
    "endIndex": 32,
    "text": "2."
  }
]

// tickOffset is in chord units: N quarter notes = N * CHORD_TICKS_PER_QUARTER.
const chords: ChordSymbol[] = [
  { id: "nmwpp6acz2", measureIndex: 0, tickOffset: 0, text: "C" },
  { id: "nmwpp6cvg3", measureIndex: 2, tickOffset: 0, text: "Am" },
  { id: "nmwpp6f1w4", measureIndex: 3, tickOffset: 0, text: "A" },
  { id: "nmwpp6l9r5", measureIndex: 3, tickOffset: (3 * CHORD_TICKS_PER_QUARTER) / 2, text: "D/F#" },
  { id: "nmwpp6vqb6", measureIndex: 9, tickOffset: 0, text: "Cm75b" },
  { id: "nmwpp7l227", measureIndex: 10, tickOffset: 0, text: "Bdim" },
  { id: "nmwpp7r9w8", measureIndex: 11, tickOffset: 0, text: "Gsus4" },
  { id: "nmwpp7s0w9", measureIndex: 11, tickOffset: 2 * CHORD_TICKS_PER_QUARTER, text: "G" },
  { id: "nmwpp81a6a", measureIndex: 12, tickOffset: 0, text: "Fadd9" },
  { id: "nmwpp8caob", measureIndex: 12, tickOffset: 2 * CHORD_TICKS_PER_QUARTER, text: "F#dim7" },
  { id: "nmwpp8j1kc", measureIndex: 13, tickOffset: 0, text: "F7" },
  { id: "nmwpp8jjpd", measureIndex: 13, tickOffset: 2 * CHORD_TICKS_PER_QUARTER, text: "Cmaj7" },
  { id: "nmwpp8zq2e", measureIndex: 14, tickOffset: 0, text: "CM7" },
  { id: "nmwpp9et9g", measureIndex: 14, tickOffset: (7 * CHORD_TICKS_PER_QUARTER) / 4, text: "C+" },
  { id: "nmwpp9mlvh", measureIndex: 14, tickOffset: (13 * CHORD_TICKS_PER_QUARTER) / 4, text: "G69" },
  { id: "nmwppdoqt5q", measureIndex: 1, tickOffset: 0, text: "C" },
]

export const DEMO_SCORE: Score = {
  id: "demo-score-001",
  version: CURRENT_VERSION,
  title: "Demo Score",
  subtitle: "M1–M6 feature coverage + Bagimu Negeri (measures 22–31)",
  composer: "This is composer",
  lyricist: "This is lyricist",
  arranger: "This is arranger",
  footerText: "Fonata — Demo Score",
  keySignature: {"type":"fourths","value":1},
  tonicMode: "do",
  timeSignature: {"numerator":4,"denominator":4},
  tempo: {"bpm":72,"label":"Andante"},
  parts: [
    {
      id: "part-soprano",
      name: "Soprano",
      color: "var(--voice-soprano)",
      visible: true,
      measures: sopranoMeasures,
      lyricLines: sopranoLyrics,
      hideEmptyVerses: true, hideWhenEmpty: false,
    },
    {
      id: "part-alto",
      name: "Alto",
      color: "var(--voice-alto)",
      visible: true,
      measures: altoMeasures,
      lyricLines: altoLyrics,
      hideEmptyVerses: true, hideWhenEmpty: false,
    },
    {
      id: "part-tenor",
      name: "Tenor",
      color: "var(--voice-tenor)",
      visible: true,
      measures: tenorMeasures,
      lyricLines: tenorLyrics,
      hideEmptyVerses: true, hideWhenEmpty: false,
    },
    {
      id: "part-bass",
      name: "Bass",
      color: "var(--voice-bass)",
      visible: true,
      measures: bassMeasures,
      lyricLines: bassLyrics,
      hideEmptyVerses: true, hideWhenEmpty: false,
    },
  ],
  measureProperties: demoMeasureProperties,
  layoutMode: "onePerRow",
  measuresPerRow: 4,
  lineBreaks: [9,26,30],
  pageBreaks: [17],   // added for coverage
  midBarBreaks: [
    { measureIndex: 32, eighthOffset: 4, kind: "line", barline: "double" },   // bar 33, after beat 2
    { measureIndex: 35, eighthOffset: 4, kind: "page", barline: "none" },     // bar 36, after beat 2
  ],
  slurs,
  annotations,
  voltas,
  chords,
  displaySettings: DEFAULT_DISPLAY_SETTINGS,
  createdAt: "2026-05-08T00:00:00.000Z",
  updatedAt: "2026-07-04T06:33:05.578Z",
}
