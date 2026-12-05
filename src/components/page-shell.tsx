import type { ReactNode } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { CurrentUser } from "@/server/auth/session";
import { SiteHeader } from "./site-header";

export function PageShell({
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
  return (
    <>
      <SiteHeader lang={lang} dict={dict} user={user} path={path} />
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
