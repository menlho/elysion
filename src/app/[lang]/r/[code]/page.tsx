import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { PageShell } from "@/components/page-shell";
import { buttonClass, PageTitle, Panel } from "@/components/ui";
import { hasRole } from "@/lib/auth/roles";
import { getRaidInstance } from "@/lib/game/raids";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { loginPath, raidPath } from "@/lib/raids/links";
import { shareDescription } from "@/lib/raids/share";
import { formatRaidDate } from "@/lib/time";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
import { isRaidEnded } from "@/server/raids/rules";
import { getRaidShare, type RaidShare } from "@/server/raids/repository";

// Une seule lecture en base pour les métadonnées et la page.
const loadShare = cache((code: string) => getRaidShare(db(), code));

function describe(share: RaidShare, lang: Locale, dict: Dictionary) {
  const instance = getRaidInstance(share.instanceSlug);
  const name = instance?.name ?? share.instanceSlug;
  const description = shareDescription(
    {
      date: formatRaidDate(share.startsAt, lang),
      signedUp: share.signedUp,
      size: instance?.size,
      cancelled: share.status === "cancelled",
    },
    dict.share,
  );
  return { name, description };
}

// Couleur de la barre latérale de l'aperçu Discord : l'accent du site.
export const viewport: Viewport = { themeColor: "#5bd6a8" };

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/r/[code]">): Promise<Metadata> {
  const { lang, code } = await params;
  if (!isLocale(lang)) return {};
  const dict = await getDictionary(lang);
  const share = await loadShare(code);
  const robots = { index: false, follow: false };
  if (!share) return { title: dict.notFound.title, robots };
  const { name, description } = describe(share, lang, dict);
  const title = `${name} · Elysion`;
  return {
    title,
    description,
    robots,
    openGraph: {
      title,
      description,
      siteName: "Elysion",
      type: "website",
      locale: lang === "fr" ? "fr_FR" : "en_GB",
    },
    twitter: { card: "summary", title, description },
  };
}

export default async function SharedRaidPage({ params }: PageProps<"/[lang]/r/[code]">) {
  const { lang, dict } = await resolveLang(params);
  const { code } = await params;
  const share = await loadShare(code);
  if (!share) notFound();

  const user = await getCurrentUser();
  // Un membre connecté arrive directement sur la page du raid.
  if (user && hasRole(user.role, "member")) redirect(raidPath(lang, share.id));

  const { name, description } = describe(share, lang, dict);
  const t = dict.share;

  // Visiteur (ou compte pas encore validé) : aperçu public, sans aucun nom de joueur,
  // et invitation polie à se connecter pour voir le détail et s'inscrire.
  return (
    <PageShell lang={lang} dict={dict} user={user} path={`/r/${code}`}>
      <div className="max-w-2xl space-y-6">
        <PageTitle eyebrow={t.eyebrow}>{name}</PageTitle>
        <Panel>
          <p className="font-mono text-sm text-muted">{description}</p>
          {share.status === "scheduled" && isRaidEnded(share, new Date()) && (
            <p className="mt-3 text-sm text-muted">{t.past}</p>
          )}
          <p className="mt-6 text-sm">{user ? t.pending : t.membersOnly}</p>
          <div className="mt-4">
            <Link
              href={user ? `/${lang}/compte` : loginPath(lang, raidPath(lang, share.id))}
              className={buttonClass}
            >
              {user ? t.account : t.signIn}
            </Link>
          </div>
        </Panel>
      </div>
    </PageShell>
  );
}
