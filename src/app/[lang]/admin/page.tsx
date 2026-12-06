import { PageShell } from "@/components/page-shell";
import { PanelTile } from "@/components/panel-tile";
import { PageTitle } from "@/components/ui";
import { getRaidInstance } from "@/lib/game/raids";
import { ROSTER_SIZES } from "@/lib/rosters";
import { formatRaidDate } from "@/lib/time";
import { getPanelOverview } from "@/server/admin/overview";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";

/** Panel Gestion : vue d'ensemble en tuiles, chaque tuile ouvre sa page de gestion. */
export default async function PanelPage({ params }: PageProps<"/[lang]/admin">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "officer");
  const o = await getPanelOverview(db());
  const t = dict.panel;
  const next = o.raids.next;
  const fill = (template: string, values: Record<string, string | number>) =>
    Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), template);

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/admin">
      <div className="space-y-6">
        <PageTitle eyebrow={dict.roles[user.role]}>{t.title}</PageTitle>
        <p className="text-sm text-muted">{t.intro}</p>
        <nav aria-label={t.title}>
          <ul className="grid border-l border-t border-line sm:grid-cols-2 lg:grid-cols-3">
            <li className="flex flex-col border-b border-r border-line *:flex-1">
              <PanelTile
                href={`/${lang}/admin/raids`}
                title={dict.raidsAdmin.title}
                value={o.raids.upcoming}
                caption={t.upcomingRaids}
              >
                {next ? (
                  <>
                    <span className="block text-fg">
                      {getRaidInstance(next.instanceSlug)?.name ?? next.instanceSlug}
                    </span>
                    <span className="block first-letter:uppercase">
                      {formatRaidDate(next.startsAt, lang)}
                    </span>
                    <span className="block font-mono text-xs">
                      {fill(t.present, { present: next.present, needed: next.needed })}
                    </span>
                  </>
                ) : (
                  <span className="block">{t.noRaid}</span>
                )}
                {o.raids.ended > 0 && (
                  <span className="block text-warn">
                    {fill(t.endedRaids, { n: o.raids.ended })}
                  </span>
                )}
              </PanelTile>
            </li>
            <li className="flex flex-col border-b border-r border-line *:flex-1">
              <PanelTile
                href={`/${lang}/admin/membres`}
                title={dict.membersAdmin.title}
                value={o.members.active}
                caption={t.activeMembers}
              >
                <span className={`block ${o.members.pending > 0 ? "text-warn" : ""}`}>
                  {fill(t.pendingAccounts, { n: o.members.pending })}
                </span>
                <span className={`block ${o.members.withoutRoster > 0 ? "text-warn" : ""}`}>
                  {fill(t.withoutRoster, { n: o.members.withoutRoster })}
                </span>
                <span className="block font-mono text-xs">
                  {ROSTER_SIZES.map((s) => `${s} : ${o.members.rosters[s]}`).join(" · ")}
                </span>
              </PanelTile>
            </li>
            <li className="flex flex-col border-b border-r border-line *:flex-1">
              <PanelTile
                href={`/${lang}/admin/candidatures`}
                title={dict.applicationsAdmin.title}
                value={o.applications.pending}
                caption={t.toReview}
                alert={o.applications.pending > 0}
              />
            </li>
            <li className="flex flex-col border-b border-r border-line *:flex-1">
              <PanelTile
                href={`/${lang}/admin/ressources`}
                title={dict.resourcesAdmin.title}
                value={o.resources.total}
                caption={t.items}
              >
                {o.resources.uncategorized > 0 && (
                  <span className="block text-warn">
                    {fill(t.uncategorized, { n: o.resources.uncategorized })}
                  </span>
                )}
              </PanelTile>
            </li>
            {user.role === "admin" && (
              <li className="flex flex-col border-b border-r border-line *:flex-1">
                <PanelTile
                  href={`/${lang}/admin/apercu`}
                  title={dict.nav.preview}
                  value={o.testAccounts}
                  caption={t.testAccounts}
                >
                  <span className="block">{t.previewHelp}</span>
                </PanelTile>
              </li>
            )}
          </ul>
        </nav>
      </div>
    </PageShell>
  );
}
