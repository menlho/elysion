import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { hasRole, type UserRole } from "@/lib/auth/roles";
import { SignOutButton } from "./auth-buttons";

type HeaderUser = { name: string; role: UserRole } | null;

export function SiteHeader({
  lang,
  dict,
  user = null,
  path = "",
}: {
  lang: Locale;
  dict: Dictionary;
  user?: HeaderUser;
  /** Chemin courant sans la langue, pour basculer FR/EN sur la même page. */
  path?: string;
}) {
  const other: Locale = lang === "fr" ? "en" : "fr";
  const link =
    "relative block px-3 py-2 text-muted transition-colors duration-200 hover:text-fg after:absolute after:inset-x-3 after:bottom-1 after:h-px after:origin-left after:scale-x-0 after:bg-accent after:transition-transform after:duration-300 after:ease-[var(--ease-out-soft)] hover:after:scale-x-100";
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur-sm">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:bg-accent focus:px-3 focus:py-2 focus:text-bg"
      >
        {dict.nav.skip}
      </a>
      <div className="mx-auto flex min-h-14 max-w-7xl flex-wrap items-center justify-between gap-x-4 px-4 sm:px-6">
        <Link
          href={`/${lang}`}
          className="py-3 font-display text-lg font-medium uppercase tracking-[0.35em]"
        >
          Elysion
        </Link>
        <nav aria-label={dict.nav.label} className="flex flex-wrap items-center gap-1 text-sm">
          <ul className="flex flex-wrap items-center">
            {!hasRole(user?.role, "member") && (
              <li>
                <Link href={`/${lang}/candidature`} className={link}>
                  {dict.nav.recruitment}
                </Link>
              </li>
            )}
            <li>
              <Link href={`/${lang}/ressources`} className={link}>
                {dict.nav.resources}
              </Link>
            </li>
            {hasRole(user?.role, "member") && (
              <li>
                <Link href={`/${lang}/calendrier`} className={link}>
                  {dict.nav.calendar}
                </Link>
              </li>
            )}
            {hasRole(user?.role, "member") && (
              <li>
                <Link href={`/${lang}/membres`} className={link}>
                  {dict.nav.members}
                </Link>
              </li>
            )}
            {hasRole(user?.role, "officer") && (
              <>
                <li>
                  <Link href={`/${lang}/admin/raids`} className={link}>
                    {dict.nav.raidsAdmin}
                  </Link>
                </li>
                <li>
                  <Link href={`/${lang}/admin/ressources`} className={link}>
                    {dict.nav.resourcesAdmin}
                  </Link>
                </li>
                <li>
                  <Link href={`/${lang}/admin/candidatures`} className={link}>
                    {dict.nav.applicationsAdmin}
                  </Link>
                </li>
                <li>
                  <Link href={`/${lang}/admin/membres`} className={link}>
                    {dict.nav.membersAdmin}
                  </Link>
                </li>
              </>
            )}
            {hasRole(user?.role, "admin") && (
              <li>
                <Link href={`/${lang}/admin/apercu`} className={link}>
                  {dict.nav.preview}
                </Link>
              </li>
            )}
            {user ? (
              <>
                <li>
                  <Link href={`/${lang}/compte`} className={link}>
                    {dict.nav.account}
                  </Link>
                </li>
                <li>
                  <SignOutButton label={dict.nav.signOut} redirectTo={`/${lang}`} />
                </li>
              </>
            ) : (
              <li>
                <Link href={`/${lang}/connexion`} className={link}>
                  {dict.nav.signIn}
                </Link>
              </li>
            )}
          </ul>
          <Link
            href={`/${other}${path}`}
            hrefLang={other}
            aria-label={`${dict.nav.language} : ${other.toUpperCase()}`}
            className="ml-1 border border-line px-2 py-1 font-mono text-xs uppercase transition-colors duration-200 hover:border-accent"
          >
            {other}
          </Link>
        </nav>
      </div>
    </header>
  );
}
