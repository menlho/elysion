import { PageShell } from "@/components/page-shell";
import { PageTitle, Panel } from "@/components/ui";
import { ResourceQuantity } from "@/components/resource-quantity";
import { WowheadTooltips } from "@/components/wowhead-tooltips";
import { wowheadItemUrl } from "@/lib/resources/schema";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
import { listResources } from "@/server/resources/repository";

export default async function ResourcesPage({ params }: PageProps<"/[lang]/ressources">) {
  const { lang, dict } = await resolveLang(params);
  const [user, resources] = await Promise.all([getCurrentUser(), listResources(db())]);
  const t = dict.resources;
  return (
    <PageShell lang={lang} dict={dict} user={user} path="/ressources">
      <div className="space-y-6">
        <PageTitle eyebrow={dict.nav.resources}>{t.title}</PageTitle>
        <p className="text-sm text-muted">{t.intro}</p>
        {resources.length === 0 ? (
          <p className="text-sm text-muted">{t.empty}</p>
        ) : (
          <Panel>
            <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {resources.map((r) => (
                <li key={r.id} className="border-b border-line py-2 text-sm">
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
                  )}{" "}
                  <ResourceQuantity resource={r} dict={t} />
                  {r.note && <p className="mt-0.5 text-xs text-muted">{r.note}</p>}
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
      {resources.length > 0 && <WowheadTooltips />}
    </PageShell>
  );
}
