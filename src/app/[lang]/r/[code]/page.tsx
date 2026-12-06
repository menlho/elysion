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
import { isInCalendar, shareDescription } from "@/lib/raids/share";
import { formatRaidDate } from "@/lib/time";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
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
  const inCalendar = isInCalendar(share, new Date());
  // Un membre connecté arrive directement sur le raid dans le calendrier.
  if (user && hasRole(user.role, "member") && inCalendar) {
    redirect(`/${lang}/calendrier#raid-${share.id}`);
  }

  const { name, description } = describe(share, lang, dict);
  const t = dict.share;

  return (
    <PageShell lang={lang} dict={dict} user={user} path={`/r/${code}`}>
      <div className="max-w-2xl space-y-6">
        <PageTitle eyebrow={t.eyebrow}>{name}</PageTitle>
        <Panel>
          <p className="font-mono text-sm text-muted">{description}</p>
          {!inCalendar && share.status === "scheduled" && (
            <p className="mt-3 text-sm text-muted">{t.past}</p>
          )}
          <div className="mt-6">
            <Link
              href={user ? `/${lang}/calendrier` : `/${lang}/connexion`}
              className={buttonClass}
            >
              {user ? t.open : t.signIn}
            </Link>
          </div>
        </Panel>
      </div>
    </PageShell>
  );
}
