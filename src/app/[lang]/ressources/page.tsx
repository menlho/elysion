import { PageShell } from "@/components/page-shell";
import { ResourceIcon } from "@/components/resource-icon";
import { ResourceQuantity } from "@/components/resource-quantity";
import { PageTitle } from "@/components/ui";
import { TouchTooltips } from "@/components/touch-tooltips";
import { WowheadTooltips } from "@/components/wowhead-tooltips";
import { qualityClass } from "@/lib/resources/quality";
import { groupByItemClass, localizedName, wowheadItemUrl } from "@/lib/resources/schema";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
import { listResources } from "@/server/resources/repository";

export default async function ResourcesPage({ params }: PageProps<"/[lang]/ressources">) {
  const { lang, dict } = await resolveLang(params);
  // Réservée aux membres : un visiteur ou un candidat en attente est redirigé.
  const user = await requirePageRole(lang, "member");
  const resources = await listResources(db());
  const t = dict.resources;
  const groups = groupByItemClass(resources, lang);
  return (
    <PageShell lang={lang} dict={dict} user={user} path="/ressources">
      <div className="space-y-6">
        <PageTitle eyebrow={dict.nav.resources}>{t.title}</PageTitle>
        <p className="text-sm text-muted">{t.intro}</p>
        {groups.length === 0 ? (
          <p className="text-sm text-muted">{t.empty}</p>
        ) : (
          <>
            <nav aria-label={t.title} className="flex flex-wrap gap-2 text-xs">
              {groups.map((g) => (
                <a
                  key={g.key}
                  href={`#${g.key}`}
                  className="border border-line px-2 py-1 uppercase tracking-widest text-muted transition-colors hover:border-accent hover:text-fg"
                >
                  {g.subclassName ?? t.otherCategory}
                  <span className="ml-1.5 font-mono text-muted">{g.items.length}</span>
                </a>
              ))}
            </nav>
            <div className="space-y-8">
              {groups.map((g) => (
                <section
                  key={g.key}
                  id={g.key}
                  aria-labelledby={`${g.key}-title`}
                  className="scroll-mt-20"
                >
                  <h2
                    id={`${g.key}-title`}
                    className="mb-3 flex items-baseline justify-between border-b border-line pb-2 text-xs uppercase tracking-widest text-muted"
                  >
                    <span>
                      {g.className && g.className !== g.subclassName && (
                        <span className="text-muted">{g.className} · </span>
                      )}
                      <span className="text-fg">{g.subclassName ?? t.otherCategory}</span>
                    </span>
                    <span className="font-mono">
                      {t.count.replace("{n}", String(g.items.length))}
                    </span>
                  </h2>
                  <ul className="grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
                    {g.items.map((r) => (
                      <li
                        key={r.id}
                        className="flex items-center gap-3 bg-surface p-3 text-sm transition-colors hover:bg-bg"
                      >
                        <ResourceIcon
                          icon={r.itemIcon}
                          href={r.itemId ? wowheadItemUrl(r.itemId, lang) : null}
                        />
                        <div className="min-w-0 flex-1">
                          {r.itemId ? (
                            <a
                              href={wowheadItemUrl(r.itemId, lang)}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-item-tooltip
                              className={`block truncate hover:underline ${qualityClass(r.itemQuality)}`}
                            >
                              {localizedName(r, lang)}
                            </a>
                          ) : (
                            <span className="block truncate">{localizedName(r, lang)}</span>
                          )}
                          {r.note && <p className="mt-0.5 truncate text-xs text-muted">{r.note}</p>}
                        </div>
                        <ResourceQuantity resource={r} dict={t} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
      {resources.length > 0 && (
        <>
          <WowheadTooltips />
          <TouchTooltips />
        </>
      )}
    </PageShell>
  );
}
