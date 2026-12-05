import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import type { Plugin } from "vite"
import { CONTACT_EMAIL_PARTS } from "./src/lib/contact-email"

/**
 * Fails `pnpm build` if the full contact address shows up anywhere in the output folder.
 *
 * Why: the address must only be joined in the visitor's browser (anti-spam, see src/lib/contact-email.ts).
 * The minifier can quietly undo that by joining the parts at build time. This check catches it.
 *
 * If this fails:
 * 1. Open the file named in the error.
 * 2. Find where the parts got joined at build time: a plain "x@y" string, or a `.join("@")` the minifier folded.
 * 3. Build it with `contactEmailAddress()` instead.
 */
export function contactEmailGuardPlugin(): Plugin {
  // Joined here on purpose: this file runs in Node at build time and is never shipped.
  const address = CONTACT_EMAIL_PARTS.join("@")
  let outputDirectory = ""

  return {
    name: "fonata-contact-email-guard",
    apply: "build",
    configResolved(config) {
      outputDirectory = path.resolve(config.root, config.build.outDir)
    },
    // closeBundle runs after every file is written, public/ copies and emitted pages included.
    closeBundle() {
      const leakingFiles = listFiles(outputDirectory).filter((filePath) =>
        readFileSync(filePath).includes(address),
      )
      if (leakingFiles.length > 0) {
        const fileList = leakingFiles.map((filePath) => `  - ${path.relative(outputDirectory, filePath)}`).join("\n")
        throw new Error(
          `Contact address found as plain text in the build output:\n${fileList}\n` +
            `Build it at runtime with contactEmailAddress() (src/lib/contact-email.ts).`,
        )
      }
    },
  }
}

function listFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name)
    return entry.isDirectory() ? listFiles(entryPath) : [entryPath]
  })
}
