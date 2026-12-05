import { Fragment, useEffect, useState, type CSSProperties } from "react"
import { Moon, Sun } from "lucide-react"
import principles from "@/src/content/principles.json"
import { handleLinkClick, type PrinciplesLanguage } from "@/src/routing"
import { contactEmailAddress } from "@/src/lib/contact-email"

/**
 * The About page defaults to light, even though the editor shell is dark: long-form text is easier
 * to read on a light page. A header button switches to dark, remembered per browser.
 * Same palettes and storage key as PAGE_STYLES / THEME_STORAGE_KEY in vite-plugin-principles-pages.ts.
 * Dark is low-glare on purpose: a lifted neutral gray background and dimmed off-white text, not
 * near-black + near-white, which strains the eyes over long reading.
 */
const PRINCIPLES_THEME_STORAGE_KEY = "not-angka-principles-theme-v1"

type PrinciplesTheme = "light" | "dark"

const PRINCIPLES_THEMES: Record<PrinciplesTheme, CSSProperties> = {
  light: {
    colorScheme: "light",
    "--principles-bg": "#f1f7f3",
    "--principles-ink": "#1c1d21",
    "--principles-muted": "#56645c",
    "--principles-line": "#d6e6dc",
    "--principles-accent": "#1E8A5E",
    "--principles-code": "#e3eee7",
    "--principles-on-accent": "#ffffff",
  } as CSSProperties,
  dark: {
    colorScheme: "dark",
    "--principles-bg": "#1f2023",
    "--principles-ink": "#d4d4d4",
    "--principles-muted": "#a3a3a3",
    "--principles-line": "#35373b",
    "--principles-accent": "#5BBF92",
    "--principles-code": "#2b2d31",
    "--principles-on-accent": "#14251c",
  } as CSSProperties,
}

function readStoredTheme(): PrinciplesTheme {
  try {
    return localStorage.getItem(PRINCIPLES_THEME_STORAGE_KEY) === "dark" ? "dark" : "light"
  } catch {
    return "light"
  }
}

function storeTheme(theme: PrinciplesTheme) {
  try {
    localStorage.setItem(PRINCIPLES_THEME_STORAGE_KEY, theme)
  } catch {
    // Storage blocked (private window, site data off): the choice just isn't remembered.
  }
}

/**
 * Inline markup in principles.json: `code` (backticks) and *italic* (asterisks).
 * Keep in sync with renderInline in vite-plugin-principles-pages.ts.
 */
function renderInline(text: string) {
  return text.split("`").map((codeSplitPart, codeIndex) =>
    codeIndex % 2 === 1 ? (
      <code key={codeIndex} className="rounded bg-[var(--principles-code)] px-1 py-0.5 text-[0.9em]">
        {codeSplitPart}
      </code>
    ) : (
      <Fragment key={codeIndex}>
        {codeSplitPart.split("*").map((italicSplitPart, italicIndex) =>
          italicIndex % 2 === 1 ? <em key={italicIndex}>{italicSplitPart}</em> : <Fragment key={italicIndex}>{italicSplitPart}</Fragment>,
        )}
      </Fragment>
    ),
  )
}

export function PrinciplesPage({ language }: { language: PrinciplesLanguage }) {
  const page = principles[language]
  const otherLanguage: PrinciplesLanguage = language === "en" ? "id" : "en"
  const otherPage = principles[otherLanguage]
  const [theme, setTheme] = useState<PrinciplesTheme>(readStoredTheme)
  const isDark = theme === "dark"

  function toggleTheme() {
    const nextTheme: PrinciplesTheme = isDark ? "light" : "dark"
    setTheme(nextTheme)
    storeTheme(nextTheme)
  }

  // The editor shell owns <title> and <html lang>; restore them when leaving.
  useEffect(() => {
    const previousTitle = document.title
    const previousLanguage = document.documentElement.lang
    document.title = page.title
    document.documentElement.lang = page.lang
    window.scrollTo(0, 0)
    return () => {
      document.title = previousTitle
      document.documentElement.lang = previousLanguage
    }
  }, [page.title, page.lang])

  return (
    <div
      style={PRINCIPLES_THEMES[theme]}
      className="min-h-screen bg-[var(--principles-bg)] text-[var(--principles-ink)]"
    >
      <header className="mx-auto flex max-w-2xl items-center justify-between px-5 pt-6 text-sm">
        <a
          href="/"
          onClick={(event) => handleLinkClick(event, "/")}
          className="text-xl font-bold tracking-tight"
        >
          <span className="text-[var(--principles-accent)]">F</span>onata
        </a>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={toggleTheme}
            aria-pressed={isDark}
            aria-label={isDark ? page.lightModeLabel : page.darkModeLabel}
            title={isDark ? page.lightModeLabel : page.darkModeLabel}
            className="rounded-md border border-[var(--principles-line)] p-1.5 text-[var(--principles-ink)] hover:border-[var(--principles-accent)]"
          >
            {isDark ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
          </button>
          <a
            href={otherPage.path}
            hrefLang={otherPage.lang}
            lang={otherPage.lang}
            onClick={(event) => handleLinkClick(event, otherPage.path)}
            className="text-[var(--principles-accent)] hover:underline"
          >
            {page.switchLabel}
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-5 pb-12 pt-8 leading-relaxed">
        <h1 className="mb-2 text-4xl font-bold tracking-tight">{renderInline(page.heading)}</h1>
        <p className="mb-10 text-lg text-[var(--principles-muted)]">{renderInline(page.lead)}</p>
        {page.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="mb-1.5 mt-9 text-xl font-semibold">{renderInline(section.heading)}</h2>
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph} className="mb-3.5">
                {renderInline(paragraph)}
              </p>
            ))}
          </section>
        ))}
        <a
          href="/#editor"
          onClick={(event) => handleLinkClick(event, "/")}
          className="mt-3 inline-block rounded-lg bg-[var(--principles-accent)] px-4 py-2.5 font-semibold text-[var(--principles-on-accent)]"
        >
          {page.cta}
        </a>
      </main>
      <footer className="mx-auto max-w-2xl border-t border-[var(--principles-line)] px-5 py-5 text-sm text-[var(--principles-muted)]">
        © 2026 Fonata · fonata.justquarter.com ·{" "}
        <a href={`mailto:${contactEmailAddress()}`} className="text-[var(--principles-accent)] hover:underline">
          {contactEmailAddress()}
        </a>
      </footer>
    </div>
  )
}
