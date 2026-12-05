import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";

export function SiteHeader({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const other: Locale = lang === "fr" ? "en" : "fr";
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur-sm">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:bg-accent focus:px-3 focus:py-2 focus:text-bg"
      >
        {dict.nav.skip}
      </a>
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link
          href={`/${lang}`}
          className="font-display text-lg font-medium uppercase tracking-[0.35em]"
        >
          Elysion
        </Link>
        <nav aria-label={dict.nav.label} className="flex items-center gap-1 text-sm">
          <ul className="hidden items-center sm:flex">
            <li>
              <a href={`/${lang}#calendar`} className="px-3 py-2 text-muted hover:text-fg">
                {dict.nav.calendar}
              </a>
            </li>
            <li>
              <a href={`/${lang}#recruitment`} className="px-3 py-2 text-muted hover:text-fg">
                {dict.nav.recruitment}
              </a>
            </li>
            <li>
              <a href={`/${lang}#resources`} className="px-3 py-2 text-muted hover:text-fg">
                {dict.nav.resources}
              </a>
            </li>
          </ul>
          <Link
            href={`/${other}`}
            hrefLang={other}
            aria-label={`${dict.nav.language} : ${other.toUpperCase()}`}
            className="border border-line px-2 py-1 font-mono text-xs uppercase hover:border-accent"
          >
            {other}
          </Link>
        </nav>
      </div>
    </header>
  );
}
