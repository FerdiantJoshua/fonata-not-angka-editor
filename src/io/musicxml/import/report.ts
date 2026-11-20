// The conversion report: one line per kind of issue, with a count and the first bars it hit.
//
// - `kind` is a closed union, so tests assert exact lines.
// - Bars are shown the way the user sees them: a pickup bar is bar 0.
export const REPORT_BAR_LIMIT = 5

interface KindInfo {
  // The line reads "<count> <one | many>[, in bars …]".
  one: string
  many: string
  hasBars: boolean
}

export const REPORT_KINDS = {
  graceNote: { one: "grace note was dropped", many: "grace notes were dropped", hasBars: true },
  noType: { one: "note had no readable length and was dropped", many: "notes had no readable length and were dropped", hasBars: true },
  shortNote: { one: "note shorter than a 32nd was rounded up to a 32nd", many: "notes shorter than a 32nd were rounded up to a 32nd", hasBars: true },
  durationMismatch: { one: "note's length in the file disagrees with its written type; the written type was used", many: "notes' lengths in the file disagree with their written types; the written types were used", hasBars: true },
  overfullBar: { one: "bar holds more than its length and shows as invalid", many: "bars hold more than their length and show as invalid", hasBars: true },
  tupletUnsupported: { one: "tuplet Fonata can't hold (ratio or nesting) became plain notes", many: "tuplets Fonata can't hold (ratio or nesting) became plain notes", hasBars: true },
  tupletDot: { one: "dotted tuplet note lost its dot", many: "dotted tuplet notes lost their dots", hasBars: true },
  respelled: { one: "note written two steps from the key was respelled", many: "notes written two steps from the key were respelled", hasBars: true },
  octaveBeyondLimit: { one: "note needs more than 4 octave dots and was kept as is", many: "notes need more than 4 octave dots and were kept as is", hasBars: false },
  chordTrimmed: { one: "chord with more than 3 pitches lost its lowest pitch", many: "chords with more than 3 pitches lost their lowest pitches", hasBars: true },
  ornamentDropped: { one: "articulation or ornament Fonata has no mark for was dropped", many: "articulations or ornaments Fonata has no mark for were dropped", hasBars: true },
  tieDropped: { one: "tie with no matching note after it was dropped", many: "ties with no matching note after them were dropped", hasBars: true },
  slurUnmatched: { one: "slur with no matching end was dropped", many: "slurs with no matching end were dropped", hasBars: true },
  directionExcluded: { one: "direction on a staff you didn't include was dropped", many: "directions on staves you didn't include were dropped", hasBars: true },
  dynamicAsText: { one: "dynamic Fonata doesn't offer became text", many: "dynamics Fonata doesn't offer became text", hasBars: true },
  rehearsalExtra: { one: "second rehearsal mark in a bar was dropped", many: "second rehearsal marks in a bar were dropped", hasBars: true },
  rehearsalTrimmed: { one: "rehearsal mark was cut to 4 characters", many: "rehearsal marks were cut to 4 characters", hasBars: true },
  harmonyDuplicate: { one: "chord symbol on a beat that already had one was dropped", many: "chord symbols on beats that already had one were dropped", hasBars: true },
  voltaOverlap: { one: "ending that overlaps an earlier one was dropped", many: "endings that overlap an earlier one were dropped", hasBars: true },
  barStyleDropped: { one: "barline style Fonata doesn't have became a normal barline", many: "barline styles Fonata doesn't have became normal barlines", hasBars: true },
  keyChangeMode: { one: "key change kept the tonic mode already in force", many: "key changes kept the tonic mode already in force", hasBars: true },
  keySpelling: { one: "key of seven sharps or flats was written as Db or B (same numerals)", many: "keys of seven sharps or flats were written as Db or B (same numerals)", hasBars: true },
  keyOutOfRange: { one: "key with more than seven sharps or flats was read as C", many: "keys with more than seven sharps or flats were read as C", hasBars: true },
  otherPartDiffers: { one: "key or meter in another part differs from the first part and was not applied", many: "keys or meters in other parts differ from the first part and were not applied", hasBars: true },
  breaksIgnored: { one: "system or page break was ignored", many: "system or page breaks were ignored", hasBars: false },
} satisfies Record<string, KindInfo>

export type ReportKind = keyof typeof REPORT_KINDS

export interface ReportLine {
  kind: ReportKind
  text: string
}

function listBars(bars: number[], total: number): string {
  const hasMore = total > bars.length
  if (hasMore) return `bars ${bars.join(", ")} and others`
  if (bars.length === 1) return `bar ${bars[0]}`
  return `bars ${bars.slice(0, -1).join(", ")} and ${bars[bars.length - 1]}`
}

interface Entry {
  count: number
  bars: number[]               // user-facing numbers, the first REPORT_BAR_LIMIT distinct ones
  distinctBars: Set<number>
}

export class ReportCollector {
  private readonly entries = new Map<ReportKind, Entry>()
  private readonly firstBarNumber: number

  // `hasPickup`: bar 0 is the pickup, so measure index 0 shows as bar 0.
  constructor(hasPickup: boolean) {
    this.firstBarNumber = hasPickup ? 0 : 1
  }

  add(kind: ReportKind, measureIndex?: number, count = 1): void {
    const entry = this.entries.get(kind) ?? { count: 0, bars: [], distinctBars: new Set<number>() }
    entry.count += count
    if (measureIndex !== undefined) {
      const bar = measureIndex + this.firstBarNumber
      if (!entry.distinctBars.has(bar)) {
        entry.distinctBars.add(bar)
        if (entry.bars.length < REPORT_BAR_LIMIT) entry.bars.push(bar)
      }
    }
    this.entries.set(kind, entry)
  }

  get isEmpty(): boolean {
    return this.entries.size === 0
  }

  lines(): ReportLine[] {
    const lines: ReportLine[] = []
    for (const [kind, entry] of this.entries) {
      const info: KindInfo = REPORT_KINDS[kind]
      const sentence = `${entry.count} ${entry.count === 1 ? info.one : info.many}`
      const where = info.hasBars && entry.bars.length > 0 ? `, in ${listBars(entry.bars, entry.distinctBars.size)}` : ""
      lines.push({ kind, text: `${sentence}${where}` })
    }
    return lines
  }
}
