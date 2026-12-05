import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { loadHeaderAccount } from "@/server/header-account";
import { fetchCharacterAvatar } from "@/server/integrations/character-profile";
import { blizzardCredentials } from "@/server/integrations/blizzard-token";
import { SiteHeader } from "./site-header";

/** Avatar et notifications de l'en-tête pour le joueur connecté (null pour un visiteur). */
export async function getHeaderAccount(user: CurrentUser | null) {
  if (!user) return null;
  const credentials = blizzardCredentials();
  return loadHeaderAccount(db(), user, (main) => fetchCharacterAvatar(main, { credentials }));
}

export async function PageShell({
  lang,
  dict,
  user,
  path,
  children,
}: {
  lang: Locale;
  dict: Dictionary;
  user: CurrentUser | null;
  path: string;
  children: ReactNode;
}) {
  const account = await getHeaderAccount(user);
  return (
    <>
      <SiteHeader lang={lang} dict={dict} user={user} account={account} path={path} />
      <main id="content" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="animate-enter">{children}</div>
      </main>
      <footer className="border-t border-line">
        <p className="mx-auto max-w-7xl px-4 py-6 font-mono text-xs text-muted sm:px-6">
          {dict.footer.fanSite}
        </p>
      </footer>
    </>
  );
}
