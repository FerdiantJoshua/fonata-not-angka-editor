import { Fragment, useEffect } from "react"
import principles from "@/src/content/principles.json"
import { handleLinkClick, type PrinciplesLanguage } from "@/src/routing"

/**
 * Inline markup in principles.json: `code` (backticks) and *italic* (asterisks).
 * Keep in sync with renderInline in vite-plugin-principles-pages.ts.
 */
function renderInline(text: string) {
  return text.split("`").map((codeSplitPart, codeIndex) =>
    codeIndex % 2 === 1 ? (
      <code key={codeIndex} className="rounded bg-muted px-1 py-0.5 text-[0.9em]">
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
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-2xl items-center justify-between px-5 pt-6 text-sm">
        <a
          href="/"
          onClick={(event) => handleLinkClick(event, "/")}
          className="text-xl font-bold tracking-tight"
        >
          <span className="text-primary">F</span>onata
        </a>
        <a
          href={otherPage.path}
          hrefLang={otherPage.lang}
          lang={otherPage.lang}
          onClick={(event) => handleLinkClick(event, otherPage.path)}
          className="text-primary hover:underline"
        >
          {page.switchLabel}
        </a>
      </header>
      <main className="mx-auto max-w-2xl px-5 pb-12 pt-8 leading-relaxed">
        <h1 className="mb-2 text-4xl font-bold tracking-tight">{renderInline(page.heading)}</h1>
        <p className="mb-10 text-lg text-muted-foreground">{renderInline(page.lead)}</p>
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
          href="/"
          onClick={(event) => handleLinkClick(event, "/")}
          className="mt-3 inline-block rounded-lg bg-primary px-4 py-2.5 font-semibold text-primary-foreground"
        >
          {page.cta}
        </a>
      </main>
      <footer className="mx-auto max-w-2xl border-t px-5 py-5 text-sm text-muted-foreground">
        © 2026 Fonata · fonata.justquarter.com
      </footer>
    </div>
  )
}
