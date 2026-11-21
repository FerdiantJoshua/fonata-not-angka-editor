// Two files shared by the import tests:
// 1. DEMO_XML: DEMO_SCORE through our exporter, built each run. Never stale.
// 2. FOREIGN_MXL: "Meraja Dalam Hatiku", a compressed MuseScore Studio 4.6.5 file (Descant, Women, Men,
//    Piano on 2 staves; voices 1/2/5; 64 bars; A → Bb in bar 54). Covers files we didn't write, and a real
//    .mxl container (no mimetype entry, no media-type on the rootfile). Name has a capital D: keep it exact.
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { DEMO_SCORE } from "@/src/model/demo-score"
import { readMusicXmlPrefs, serializeMusicXml } from "../index"

// Tenor and Bass on the bass clef, one octave down: how the demo is usually exported.
const DEMO_PREFS = readMusicXmlPrefs({
  musicxml: {
    baseOctave: 4,
    parts: {
      "part-tenor": { octaveShift: -1, clef: "bass" },
      "part-bass": { octaveShift: -1, clef: "bass" },
    },
  },
})

export const DEMO_XML = serializeMusicXml(DEMO_SCORE, DEMO_PREFS, {
  includedPartIds: DEMO_SCORE.parts.map((part) => part.id),
})

export const FOREIGN_MXL = new Uint8Array(readFileSync(resolve(__dirname, "fixtures/Meraja Dalam Hatiku.mxl")))
