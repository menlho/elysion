import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { RaidCountdown } from "@/components/raid-countdown";
import { RoleIcon } from "@/components/role-icon";
import { ShareRaidButton } from "@/components/share-raid-button";
import { Notice, PageTitle } from "@/components/ui";
import { COMBAT_ROLES } from "@/lib/game/classes";
import { getRaidInstance } from "@/lib/game/raids";
import { raidPath } from "@/lib/raids/links";
import { formatRaidDate } from "@/lib/time";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
import { listUpcomingRaids } from "@/server/raids/repository";
import { summarize } from "@/server/raids/rules";

/** Calendrier : les raids à venir, l'un sous l'autre. Chaque titre ouvre la page du raid. */
export default async function CalendarPage({ params }: PageProps<"/[lang]/calendrier">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "member");
  const raids = await listUpcomingRaids(db());
  const t = dict.calendar;
  const now = new Date().getTime();
  const countdownLabels = {
    startsIn: t.countdownStartsIn,
    started: t.countdownStarted,
    day: t.countdownDay,
  };

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/calendrier">
      <div className="space-y-6">
        <PageTitle eyebrow={t.timezone}>{t.title}</PageTitle>
        {raids.length === 0 ? (
          <Notice tone="info">{t.empty}</Notice>
        ) : (
          <ul className="divide-y divide-line border border-line bg-surface">
            {raids.map((raid) => {
              const instance = getRaidInstance(raid.instanceSlug);
              const name = instance?.name ?? raid.instanceSlug;
              const date = formatRaidDate(raid.startsAt, lang);
              const summary = summarize(raid.roster);
              const needs = { tank: raid.needTank, heal: raid.needHeal, dps: raid.needDps };
              const status = raid.roster.find((l) => l.userId === user.id)?.status ?? "none";

              return (
                <li
                  key={raid.id}
                  data-raid={raid.id}
                  className="group relative flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-4 transition-colors duration-200 hover:bg-bg sm:flex-nowrap sm:px-6"
                >
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-base uppercase tracking-[0.2em] sm:text-lg">
                      {/* Lien étiré : toute la ligne ouvre le raid, sauf le bouton de partage. */}
                      <Link
                        href={raidPath(lang, raid.id)}
                        className="transition-colors duration-200 after:absolute after:inset-0 group-hover:text-accent focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-1 focus-visible:after:-outline-offset-1 focus-visible:after:outline-accent"
                      >
                        {name}
                      </Link>
                    </h2>
                    <p className="mt-1 font-mono text-xs text-muted first-letter:uppercase sm:text-sm">
                      {date} · {instance?.size} {t.players}
                    </p>
                    <RaidCountdown
                      startsAt={raid.startsAt.toISOString()}
                      now={now}
                      labels={countdownLabels}
                      className="mt-1"
                    />
                  </div>

                  <dl className="hidden gap-4 font-mono text-xs md:flex">
                    {COMBAT_ROLES.map((role) => (
                      <div key={role} className="text-center">
                        <dt className="flex items-center justify-center gap-1 uppercase tracking-widest text-muted">
                          <RoleIcon role={role} className="size-3.5" />
                          {dict.combatRoles[role]}
                        </dt>
                        <dd
                          className={
                            summary.presentByRole[role] < needs[role] ? "text-warn" : "text-accent"
                          }
                        >
                          {summary.presentByRole[role]}/{needs[role]}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <p
                    className={`w-24 border px-2 py-1 text-center font-mono text-xs uppercase tracking-widest ${
                      status === "present"
                        ? "border-accent text-accent"
                        : status === "none"
                          ? "border-line text-muted"
                          : "border-line-strong text-fg"
                    }`}
                  >
                    <span className="sr-only">{t.myStatus} : </span>
                    {dict.statuses[status]}
                  </p>

                  <div className="relative z-10">
                    <ShareRaidButton
                      code={raid.shareCode}
                      raidLabel={`${name}, ${date}`}
                      placement="below"
                      labels={{ share: t.share, copied: t.shareCopied, failed: t.shareFailed }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </PageShell>
  );
}
