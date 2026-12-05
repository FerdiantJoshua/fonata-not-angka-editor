import { readFileSync } from "node:fs"
import path from "node:path"
import type { Plugin } from "vite"
import { CONTACT_EMAIL_PARTS } from "./src/lib/contact-email"

/**
 * Emits one static HTML file per language of the Principles page at build time, from
 * src/content/principles.json (the same file the in-app PrinciplesPage renders).
 *
 * Why static files when the app already renders the page: a crawler (or a first visit) gets real
 * content, <title>, canonical and hreflang in the raw HTML instead of the editor shell. In-app
 * navigation never loads these files; it is handled by src/routing.ts.
 */

const SITE_ORIGIN = "https://fonata.justquarter.com"

interface PrinciplesPageContent {
  lang: string
  path: string
  switchLabel: string
  title: string
  description: string
  heading: string
  lead: string
  cta: string
  darkModeLabel: string
  lightModeLabel: string
  sections: { heading: string; paragraphs: string[] }[]
}

const THEME_STORAGE_KEY = "not-angka-principles-theme-v1"

const PAGE_STYLES = `
  :root { color-scheme: light; --bg:#f1f7f3; --ink:#1c1d21; --muted:#56645c; --line:#d6e6dc; --accent:#1E8A5E; --code:#e3eee7; --on-accent:#fff; }
  :root[data-theme="dark"] { color-scheme: dark; --bg:#1f2023; --ink:#d4d4d4; --muted:#a3a3a3; --line:#35373b; --accent:#5BBF92; --code:#2b2d31; --on-accent:#14251c; }
  .header-actions { display: flex; align-items: center; gap: 16px; }
  .theme-toggle { display: inline-flex; color: var(--ink); background: none; border: 1px solid var(--line); border-radius: 6px; padding: 6px; cursor: pointer; }
  .theme-toggle:hover { border-color: var(--accent); }
  .theme-toggle svg { width: 16px; height: 16px; }
  .theme-toggle .icon-sun, :root[data-theme="dark"] .theme-toggle .icon-moon { display: none; }
  :root[data-theme="dark"] .theme-toggle .icon-sun { display: block; }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { background: var(--bg); color: var(--ink); font-family: "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif; line-height: 1.65; }
  a { color: var(--accent); }
  header, main, footer { max-width: 42rem; margin: 0 auto; padding-left: 20px; padding-right: 20px; }
  header { display: flex; justify-content: space-between; align-items: center; padding-top: 24px; font-size: 0.95rem; }
  .wordmark { font-weight: 700; font-size: 1.25rem; letter-spacing: -0.02em; text-decoration: none; color: var(--ink); }
  .wordmark span { color: var(--accent); }
  main { padding-top: 32px; padding-bottom: 48px; }
  h1 { font-size: clamp(1.8rem, 5vw, 2.25rem); letter-spacing: -0.02em; line-height: 1.15; margin: 0 0 8px; }
  .lead { color: var(--muted); font-size: 1.1rem; margin: 0 0 40px; }
  h2 { font-size: 1.25rem; margin: 36px 0 6px; }
  p { margin: 0 0 14px; }
  code { background: var(--code); padding: 2px 4px; border-radius: 4px; font-size: 0.9em; }
  .cta { display: inline-block; margin-top: 12px; padding: 10px 18px; border-radius: 8px; background: var(--accent); color: var(--on-accent); font-weight: 600; text-decoration: none; }
  footer { padding-top: 20px; padding-bottom: 28px; border-top: 1px solid var(--line); font-size: 0.85rem; color: var(--muted); }
`

// Lucide's Moon and Sun (same icons as the in-app page). CSS shows the moon in light, the sun in dark.
const ICON_SVG_ATTRIBUTES =
  'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"'
const THEME_TOGGLE_ICONS =
  `<svg class="icon-moon" ${ICON_SVG_ATTRIBUTES}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>` +
  `<svg class="icon-sun" ${ICON_SVG_ATTRIBUTES}><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

/** Same rules as PrinciplesPage.renderInline: `code` and *italic*. */
function renderInline(text: string): string {
  return text
    .split("`")
    .map((codeSplitPart, codeIndex) =>
      codeIndex % 2 === 1
        ? `<code>${escapeHtml(codeSplitPart)}</code>`
        : codeSplitPart
            .split("*")
            .map((italicSplitPart, italicIndex) =>
              italicIndex % 2 === 1 ? `<em>${escapeHtml(italicSplitPart)}</em>` : escapeHtml(italicSplitPart),
            )
            .join(""),
    )
    .join("")
}

function renderPage(languageKey: string, pages: Record<string, PrinciplesPageContent>): string {
  const page = pages[languageKey]
  const otherKey = Object.keys(pages).find((key) => key !== languageKey)!
  const otherPage = pages[otherKey]
  const alternates = Object.values(pages)
    .map((entry) => `<link rel="alternate" hreflang="${entry.lang}" href="${SITE_ORIGIN}${entry.path}">`)
    .join("\n")
  const sections = page.sections
    .map(
      (section) =>
        `  <section>\n    <h2>${renderInline(section.heading)}</h2>\n` +
        section.paragraphs.map((paragraph) => `    <p>${renderInline(paragraph)}</p>`).join("\n") +
        `\n  </section>`,
    )
    .join("\n")

  return `<!doctype html>
<html lang="${page.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title)}</title>
<meta name="description" content="${escapeHtml(page.description)}">
<meta name="robots" content="index, follow">
<meta name="theme-color" content="#239d6a">
<link rel="canonical" href="${SITE_ORIGIN}${page.path}">
${alternates}
<link rel="alternate" hreflang="x-default" href="${SITE_ORIGIN}${pages.en.path}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Fonata">
<meta property="og:title" content="${escapeHtml(page.title)}">
<meta property="og:description" content="${escapeHtml(page.description)}">
<meta property="og:url" content="${SITE_ORIGIN}${page.path}">
<meta property="og:image" content="${SITE_ORIGIN}/editor.webp">
<style>${PAGE_STYLES}</style>
<script>try { if (localStorage.getItem("${THEME_STORAGE_KEY}") === "dark") document.documentElement.dataset.theme = "dark" } catch (error) {}</script>
</head>
<body>
<header>
  <a class="wordmark" href="/"><span>F</span>onata</a>
  <div class="header-actions">
    <button type="button" class="theme-toggle" id="theme-toggle" aria-pressed="false" aria-label="${escapeHtml(page.darkModeLabel)}" title="${escapeHtml(page.darkModeLabel)}">${THEME_TOGGLE_ICONS}</button>
    <a href="${otherPage.path}" hreflang="${otherPage.lang}" lang="${otherPage.lang}">${escapeHtml(page.switchLabel)}</a>
  </div>
</header>
<main>
  <h1>${renderInline(page.heading)}</h1>
  <p class="lead">${renderInline(page.lead)}</p>
${sections}
  <a class="cta" href="/#editor">${escapeHtml(page.cta)}</a>
</main>
<footer>© 2026 Fonata · fonata.justquarter.com<span data-contact-email hidden> · <a></a></span></footer>
<script>
(function () {
  // Contact address is joined here, never written whole in the HTML (anti-spam).
  var address = ${JSON.stringify(CONTACT_EMAIL_PARTS)}.join("@")
  var contactSlot = document.querySelector("[data-contact-email]")
  var contactLink = contactSlot.querySelector("a")
  contactLink.href = "mailto:" + address
  contactLink.textContent = address
  contactSlot.hidden = false
})()
;(function () {
  var root = document.documentElement
  var button = document.getElementById("theme-toggle")
  var darkLabel = ${JSON.stringify(page.darkModeLabel)}
  var lightLabel = ${JSON.stringify(page.lightModeLabel)}
  function syncButton() {
    var isDark = root.dataset.theme === "dark"
    var label = isDark ? lightLabel : darkLabel
    button.setAttribute("aria-label", label)
    button.setAttribute("title", label)
    button.setAttribute("aria-pressed", String(isDark))
  }
  button.addEventListener("click", function () {
    var nextTheme = root.dataset.theme === "dark" ? "light" : "dark"
    if (nextTheme === "dark") root.dataset.theme = "dark"
    else delete root.dataset.theme
    try { localStorage.setItem("${THEME_STORAGE_KEY}", nextTheme) } catch (error) {}
    syncButton()
  })
  syncButton()
})()
</script>
</body>
</html>
`
}

export function principlesPagesPlugin(): Plugin {
  const contentPath = path.resolve(__dirname, "src/content/principles.json")
  return {
    name: "fonata-principles-pages",
    apply: "build",
    generateBundle() {
      const pages = JSON.parse(readFileSync(contentPath, "utf-8")) as Record<string, PrinciplesPageContent>
      for (const languageKey of Object.keys(pages)) {
        this.emitFile({
          type: "asset",
          fileName: `${pages[languageKey].path.replace(/^\//, "")}index.html`,
          source: renderPage(languageKey, pages),
        })
      }
    },
  }
}
