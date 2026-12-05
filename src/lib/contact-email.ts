/**
 * Support address. Always read it through contactEmailAddress(), never type it whole.
 *
 * Shown in:
 * - landing footer (index.html)
 * - About page footers (static: vite-plugin-principles-pages.ts, in-app: PrinciplesPage.tsx)
 * - Help → About (src/app-info.ts)
 *
 * Anti-spam: the full address never sits in served HTML or JS as one string.
 * - Stored as two parts, joined in the visitor's browser.
 * - Bots that scan the page source without running JavaScript find nothing.
 * - Bots that run JavaScript can still read it. This only stops the cheap ones.
 *
 * Changing the address? Edit these 2 places:
 * 1. CONTACT_EMAIL_PARTS below
 * 2. The inline footer script in index.html (plain HTML, can't import this file)
 *
 * `pnpm build` fails if the full address leaks into the output (vite-plugin-contact-email-guard.ts).
 */
export const CONTACT_EMAIL_PARTS = ["fonata-support", "justquarter.com"] as const

/**
 * "@" as a char code (64), not the literal "@".
 *
 * Why: the minifier does constant folding.
 * - `["a", "b"].join("@")` uses only fixed values, so the minifier computes it at build time.
 * - The bundle then holds the plain "a@b" string. That undoes the split above.
 *
 * Why this fixes it:
 * - The minifier doesn't evaluate String.fromCharCode(...), so it can't know the separator.
 * - So it can't fold the .join(...) either. The parts stay apart until the code runs.
 *
 * Fragile: a future minifier may learn to fold String.fromCharCode too.
 * The build guard catches that.
 */
const AT_SIGN_CHAR_CODE = 64

export function contactEmailAddress(): string {
  return CONTACT_EMAIL_PARTS.join(String.fromCharCode(AT_SIGN_CHAR_CODE))
}
