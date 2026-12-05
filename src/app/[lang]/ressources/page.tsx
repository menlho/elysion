import { PageShell } from "@/components/page-shell";
import { PageTitle, Panel } from "@/components/ui";
import { WowheadTooltips } from "@/components/wowhead-tooltips";
import { RESOURCE_CATEGORIES, wowheadItemUrl } from "@/lib/resources/schema";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
import { listResources } from "@/server/resources/repository";

export default async function ResourcesPage({ params }: PageProps<"/[lang]/ressources">) {
  const { lang, dict } = await resolveLang(params);
  const [user, resources] = await Promise.all([getCurrentUser(), listResources(db())]);
  const t = dict.resources;
  const groups = RESOURCE_CATEGORIES.map((category) => ({
    category,
    items: resources.filter((r) => r.category === category),
  })).filter((g) => g.items.length > 0);

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/ressources">
      <div className="space-y-6">
        <PageTitle eyebrow={dict.nav.resources}>{t.title}</PageTitle>
        <p className="text-sm text-muted">{t.intro}</p>
        {groups.length === 0 ? (
          <p className="text-sm text-muted">{t.empty}</p>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            {groups.map((g) => (
              <Panel key={g.category} title={t.categories[g.category]}>
                <ul className="divide-y divide-line">
                  {g.items.map((r) => (
                    <li key={r.id} className="py-2 text-sm">
                      {r.itemId ? (
                        <a
                          href={wowheadItemUrl(r.itemId, lang)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent hover:underline"
                        >
                          {r.name}
                        </a>
                      ) : (
                        <span>{r.name}</span>
                      )}
                      {r.note && <p className="mt-0.5 text-xs text-muted">{r.note}</p>}
                    </li>
                  ))}
                </ul>
              </Panel>
            ))}
          </div>
        )}
      </div>
      {groups.length > 0 && <WowheadTooltips />}
    </PageShell>
  );
}
