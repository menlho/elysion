import { notFound } from "next/navigation";
import { AzerothMap } from "@/components/azeroth-map";
import { getHeaderAccount } from "@/components/page-shell";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { RAID_INSTANCES, RAID_UNLOCK_DATE } from "@/lib/game/raids";
import { hasRole } from "@/lib/auth/roles";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { listScheduledInstanceSlugs } from "@/server/raids/repository";

/** Entrée des panneaux en cascade, en classes statiques (aucun style inline : CSP). */
const PANEL_DELAYS = [
  "[animation-delay:200ms]",
  "[animation-delay:260ms]",
  "[animation-delay:320ms]",
  "[animation-delay:380ms]",
];

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const [user, scheduled] = await Promise.all([
    getCurrentUser(),
    // La carte n'est qu'un décor : une base indisponible ne doit pas casser l'accueil.
    listScheduledInstanceSlugs(db()).catch((error: unknown) => {
      console.error("[home-map]", error instanceof Error ? error.name : "unknown");
      return [] as string[];
    }),
  ]);

  const unlock = new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Paris",
  }).format(new Date(`${RAID_UNLOCK_DATE}T12:00:00Z`));

  const panels = [
    { id: "calendar", ...dict.panels.calendar },
    { id: "recruitment", ...dict.panels.recruitment },
    { id: "resources", ...dict.panels.resources },
    { id: "guild", ...dict.panels.guild },
  ];

  return (
    <>
      <SiteHeader lang={lang} dict={dict} user={user} account={await getHeaderAccount(user)} />
      <main id="content">
        {/* Carte */}
        <section className="relative border-b border-line">
          <div className="mx-auto aspect-[1000/560] max-h-[72dvh] w-full max-w-[calc(72dvh*1000/560)]">
            <AzerothMap
              raids={RAID_INSTANCES}
              label={dict.hero.mapLabel}
              playersLabel={dict.hero.players}
              hrefFor={() => `/${lang}/calendrier`}
              highlight="onyxias-lair"
              scheduled={scheduled}
              scheduledLabel={dict.hero.scheduled}
            />
          </div>
          <div className="animate-enter border-t border-line px-4 py-6 [animation-delay:150ms] sm:pointer-events-none sm:absolute sm:bottom-6 sm:right-6 sm:border sm:bg-bg/85 sm:px-6 sm:py-5 lg:bottom-10 lg:right-10">
            <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">
              {dict.hero.eyebrow}
            </p>
            <h1 className="mt-2 font-display text-4xl font-medium uppercase tracking-[0.3em] lg:text-5xl">
              {dict.hero.title}
            </h1>
            <p className="mt-3 max-w-xs text-sm text-muted">{dict.hero.tagline}</p>
          </div>
        </section>

        {/* Bandeau d'état */}
        <section className="border-b border-line">
          <div className="mx-auto grid max-w-7xl grid-cols-2 sm:grid-cols-4">
            <dl className="contents">
              <div className="border-r border-line px-4 py-5 sm:px-6">
                <dt className="font-mono text-xs uppercase tracking-widest text-muted">
                  {dict.status.unlock}
                </dt>
                <dd className="mt-1 font-mono text-lg">{unlock}</dd>
              </div>
              <div className="px-4 py-5 sm:border-r sm:border-line sm:px-6">
                <dt className="font-mono text-xs uppercase tracking-widest text-muted">
                  {dict.status.raids}
                </dt>
                <dd className="mt-1 font-mono text-lg">{RAID_INSTANCES.length}</dd>
              </div>
              <div className="border-r border-t border-line px-4 py-5 sm:border-t-0 sm:px-6">
                <dt className="font-mono text-xs uppercase tracking-widest text-muted">
                  {dict.status.server}
                </dt>
                <dd className="mt-1 font-mono text-lg">{dict.status.serverValue}</dd>
              </div>
            </dl>
            <div className="flex items-center border-t border-line px-4 py-5 sm:border-t-0 sm:px-6">
              <a
                href={`/${lang}/candidature`}
                className="w-full border border-accent px-4 py-2 text-center text-sm uppercase tracking-widest text-accent transition-colors duration-200 hover:bg-accent hover:text-bg active:translate-y-px"
              >
                {dict.status.apply}
              </a>
            </div>
          </div>
        </section>

        {/* Panneaux */}
        <section className="mx-auto grid max-w-7xl gap-px bg-line sm:grid-cols-2 lg:grid-cols-4">
          {panels.map((panel, index) => (
            <article
              key={panel.id}
              id={panel.id}
              className={`animate-enter scroll-mt-16 bg-bg p-6 transition-colors duration-300 hover:bg-surface ${PANEL_DELAYS[index] ?? ""}`}
            >
              <h2 className="font-display text-sm uppercase tracking-[0.25em]">{panel.title}</h2>
              <p className="mt-3 text-sm text-muted">{panel.body}</p>
              {panel.id === "calendar" && (
                <a
                  href={`/${lang}/calendrier`}
                  className="mt-6 inline-block font-mono text-xs uppercase tracking-widest text-accent underline-offset-4 transition-colors hover:text-fg hover:underline"
                >
                  {dict.panels.open}
                </a>
              )}
              {panel.id === "recruitment" && (
                <a
                  href={`/${lang}/candidature`}
                  className="mt-6 inline-block font-mono text-xs uppercase tracking-widest text-accent underline-offset-4 transition-colors hover:text-fg hover:underline"
                >
                  {dict.panels.apply}
                </a>
              )}
              {panel.id === "resources" && hasRole(user?.role, "member") && (
                <a
                  href={`/${lang}/ressources`}
                  className="mt-6 inline-block font-mono text-xs uppercase tracking-widest text-accent underline-offset-4 transition-colors hover:text-fg hover:underline"
                >
                  {dict.panels.openResources}
                </a>
              )}
            </article>
          ))}
        </section>
      </main>
      <SiteFooter lang={lang} labels={dict.footer} />
    </>
  );
}
