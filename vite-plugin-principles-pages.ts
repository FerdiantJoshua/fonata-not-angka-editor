import { readFileSync } from "node:fs"
import path from "node:path"
import type { Plugin } from "vite"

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
  sections: { heading: string; paragraphs: string[] }[]
}

const PAGE_STYLES = `
  :root { --bg:#f1f7f3; --ink:#1c1d21; --muted:#56645c; --line:#d6e6dc; --accent:#1E8A5E; --code:#e3eee7; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#0f1a15; --ink:#eceae6; --muted:#93a399; --line:#22332a; --accent:#3DBF86; --code:#1c2b23; }
  }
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
  .cta { display: inline-block; margin-top: 12px; padding: 10px 18px; border-radius: 8px; background: var(--accent); color: #fff; font-weight: 600; text-decoration: none; }
  footer { padding-top: 20px; padding-bottom: 28px; border-top: 1px solid var(--line); font-size: 0.85rem; color: var(--muted); }
`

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
</head>
<body>
<header>
  <a class="wordmark" href="/"><span>F</span>onata</a>
  <a href="${otherPage.path}" hreflang="${otherPage.lang}" lang="${otherPage.lang}">${escapeHtml(page.switchLabel)}</a>
</header>
<main>
  <h1>${renderInline(page.heading)}</h1>
  <p class="lead">${renderInline(page.lead)}</p>
${sections}
  <a class="cta" href="/">${escapeHtml(page.cta)}</a>
</main>
<footer>© 2026 Fonata · fonata.justquarter.com</footer>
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
