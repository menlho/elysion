import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { hasRole, type UserRole } from "@/lib/auth/roles";
import type { HeaderAccount } from "@/server/header-account";
import { SignOutButton } from "./auth-buttons";
import { Avatar } from "./avatar";
import { HeaderMenu } from "./header-menu";

type HeaderUser = { name: string; role: UserRole } | null;

function BurgerIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 fill-none stroke-current">
      <path d="M4 7h16M4 12h16M4 17h16" strokeWidth="1.5" strokeLinecap="square" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 fill-none stroke-current">
      <path
        d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16ZM10 20.5h4"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
    </svg>
  );
}

export function SiteHeader({
  lang,
  dict,
  user = null,
  account = null,
  path = "",
}: {
  lang: Locale;
  dict: Dictionary;
  user?: HeaderUser;
  /** Avatar et notifications du joueur connecté. */
  account?: HeaderAccount | null;
  /** Chemin courant sans la langue, pour basculer FR/EN sur la même page. */
  path?: string;
}) {
  const other: Locale = lang === "fr" ? "en" : "fr";
  const notifications = account?.notifications ?? [];
  const unread = notifications.reduce((sum, n) => sum + n.count, 0);
  const displayName = account?.displayName ?? user?.name ?? "";
  const menuItem =
    "block w-full px-4 py-2 text-left text-sm text-muted transition-colors duration-200 hover:bg-bg hover:text-fg";
  const link =
    "relative block px-3 py-2 text-muted transition-colors duration-200 hover:text-fg after:absolute after:inset-x-3 after:bottom-1 after:h-px after:origin-left after:scale-x-0 after:bg-accent after:transition-transform after:duration-300 after:ease-[var(--ease-out-soft)] hover:after:scale-x-100";
  const navItems = (itemClass: string) => (
    <>
      {!hasRole(user?.role, "member") && (
        <li>
          <Link href={`/${lang}/candidature`} className={itemClass}>
            {dict.nav.recruitment}
          </Link>
        </li>
      )}
      {hasRole(user?.role, "member") && (
        <>
          <li>
            <Link href={`/${lang}/ressources`} className={itemClass}>
              {dict.nav.resources}
            </Link>
          </li>
          <li>
            <Link href={`/${lang}/calendrier`} className={itemClass}>
              {dict.nav.calendar}
            </Link>
          </li>
          <li>
            <Link href={`/${lang}/membres`} className={itemClass}>
              {dict.nav.members}
            </Link>
          </li>
        </>
      )}
      {!user && (
        <li>
          <Link href={`/${lang}/connexion`} className={itemClass}>
            {dict.nav.signIn}
          </Link>
        </li>
      )}
    </>
  );
  const burger = (
    <HeaderMenu label={dict.nav.menu} trigger={<BurgerIcon />} className="md:hidden">
      <nav aria-label={dict.nav.label}>
        <ul className="py-1">{navItems(menuItem.replace("text-left", "text-right"))}</ul>
      </nav>
    </HeaderMenu>
  );
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur-sm">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:bg-accent focus:px-3 focus:py-2 focus:text-bg"
      >
        {dict.nav.skip}
      </a>
      <div className="mx-auto flex min-h-14 max-w-7xl items-center justify-between gap-x-4 px-4 sm:px-6">
        <Link
          href={`/${lang}`}
          className="py-3 font-display text-lg font-medium uppercase tracking-[0.35em]"
        >
          Elysion
        </Link>
        <div className="flex items-center gap-1 sm:gap-2">
          <nav aria-label={dict.nav.label} className="hidden text-sm md:block">
            <ul className="flex items-center">{navItems(link)}</ul>
          </nav>
          <Link
            href={`/${other}${path}`}
            hrefLang={other}
            aria-label={`${dict.nav.language} : ${other.toUpperCase()}`}
            className="ml-1 border border-line px-2 py-1 font-mono text-xs uppercase transition-colors duration-200 hover:border-accent"
          >
            {other}
          </Link>
          {user && (
            <>
              {hasRole(user.role, "officer") && (
                <HeaderMenu
                  label={
                    unread > 0
                      ? dict.notifications.unread.replace("{count}", String(unread))
                      : dict.notifications.label
                  }
                  trigger={
                    <>
                      <BellIcon />
                      {unread > 0 && (
                        <span
                          aria-hidden="true"
                          className="absolute right-0.5 top-0.5 min-w-4 bg-alert px-1 font-mono text-[10px] leading-4 text-white"
                        >
                          {unread > 99 ? "99+" : unread}
                        </span>
                      )}
                    </>
                  }
                >
                  <p className="border-b border-line px-4 py-3 font-mono text-xs uppercase tracking-widest text-muted">
                    {dict.notifications.label}
                  </p>
                  {notifications.length === 0 ? (
                    <p className="px-4 py-3 text-sm text-muted">{dict.notifications.none}</p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {notifications.map((n) => (
                        <li key={n.kind}>
                          <Link
                            href={`/${lang}${n.path}`}
                            className="flex items-center gap-3 px-4 py-3 text-sm text-fg transition-colors duration-200 hover:bg-bg"
                          >
                            <span aria-hidden="true" className="size-1.5 shrink-0 bg-alert" />
                            {dict.notifications[n.kind].replace("{count}", String(n.count))}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </HeaderMenu>
              )}
              {/* Mobile : le burger se place avant l'avatar, qui reste tout à droite. */}
              {burger}
              <HeaderMenu
                label={dict.nav.accountMenu}
                trigger={<Avatar src={account?.avatarUrl ?? null} alt="" size="xs" />}
              >
                <p className="truncate border-b border-line px-4 py-3 text-sm text-fg">
                  {displayName}
                </p>
                <ul className="py-1">
                  <li>
                    <Link href={`/${lang}/compte`} className={menuItem}>
                      {dict.nav.account}
                    </Link>
                  </li>
                  <li>
                    <Link href={`/${lang}/compte/parametres`} className={menuItem}>
                      {dict.nav.settings}
                    </Link>
                  </li>
                  {hasRole(user.role, "officer") && (
                    <li>
                      <Link href={`/${lang}/admin`} className={menuItem}>
                        {dict.nav.panel}
                      </Link>
                    </li>
                  )}
                  <li className="mt-1 border-t border-line pt-1">
                    <SignOutButton
                      label={dict.nav.signOut}
                      redirectTo={`/${lang}`}
                      className={menuItem}
                    />
                  </li>
                </ul>
              </HeaderMenu>
            </>
          )}
          {!user && burger}
        </div>
      </div>
    </header>
  );
}
