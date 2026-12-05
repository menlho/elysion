import Link from "next/link";
import { ItemSearch } from "@/components/item-search";
import { BackToPanel } from "@/components/back-to-panel";
import { PageShell } from "@/components/page-shell";
import { QuantityField } from "@/components/quantity-field";
import {
  buttonClass,
  dangerButtonClass,
  inputClass,
  Notice,
  PageTitle,
  Panel,
  subtleButtonClass,
} from "@/components/ui";
import { ResourceQuantity } from "@/components/resource-quantity";
import { ResourceIcon } from "@/components/resource-icon";
import { TouchTooltips } from "@/components/touch-tooltips";
import { WowheadTooltips } from "@/components/wowhead-tooltips";
import { qualityClass } from "@/lib/resources/quality";
import { serverEnv } from "@/env";
import { groupByItemClass, localizedName, wowheadItemUrl } from "@/lib/resources/schema";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { listResources } from "@/server/resources/repository";
import { deleteResourceAction, refreshCategoriesAction, saveResourceAction } from "./actions";

const label = "block text-xs uppercase tracking-widest text-muted";

export default async function ResourcesAdminPage({
  params,
  searchParams,
}: PageProps<"/[lang]/admin/ressources">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "officer");
  const { ok, error, edit } = await searchParams;
  const resources = await listResources(db());
  const editing = typeof edit === "string" ? resources.find((r) => r.id === edit) : undefined;
  const err = errorMessage(dict, error);
  const t = dict.resourcesAdmin;
  const env = serverEnv();
  const categoriesAvailable = Boolean(env.BATTLENET_CLIENT_ID && env.BATTLENET_CLIENT_SECRET);

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/admin/ressources">
      <div className="space-y-6">
        <BackToPanel lang={lang} label={dict.panel.back} />
        <PageTitle eyebrow={dict.nav.admin}>{t.title}</PageTitle>
        {ok && <Notice tone="ok">{t.saved}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}
        {!categoriesAvailable && (
          <p className="border border-line-strong px-4 py-3 text-sm text-muted">
            {t.categoryMissing}
          </p>
        )}

        <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
          <Panel title={editing ? t.edit : t.create}>
            <form action={saveResourceAction} className="space-y-4" key={editing?.id ?? "new"}>
              <input type="hidden" name="lang" value={lang} />
              {editing && <input type="hidden" name="id" value={editing.id} />}
              <ItemSearch
                key={editing?.id ?? "new"}
                defaultLang={lang}
                defaultName={editing?.name}
                defaultItemId={editing?.itemId ?? null}
                defaultIcon={editing?.itemIcon ?? null}
                defaultQuality={editing?.itemQuality ?? null}
                labels={{
                  search: t.search,
                  placeholder: t.searchPlaceholder,
                  language: t.searchLanguage,
                  loading: t.searchLoading,
                  noResult: t.searchNoResult,
                  unavailable: t.searchUnavailable,
                  selected: t.searchSelected,
                  clear: t.searchClear,
                }}
              />
              <p className="text-xs text-muted">{t.categoryHint}</p>
              <QuantityField
                labels={{
                  quantity: t.quantity,
                  quantityMax: t.quantityMax,
                  quantityHint: t.quantityHint,
                }}
                defaultQuantity={editing?.quantity ?? null}
                defaultMax={editing?.quantityMax ?? false}
              />
              <label className={label}>
                {t.note}
                <input
                  name="note"
                  maxLength={200}
                  defaultValue={editing?.note ?? undefined}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={buttonClass}>
                  {editing ? t.submitEdit : t.submitCreate}
                </button>
                {editing && (
                  <Link href={`/${lang}/admin/ressources`} className={subtleButtonClass}>
                    {t.cancelEdit}
                  </Link>
                )}
              </div>
            </form>
          </Panel>

          <Panel title={t.list}>
            {categoriesAvailable && resources.some((r) => r.itemId !== null) && (
              <form
                action={refreshCategoriesAction}
                className="mb-4 flex flex-wrap items-center gap-3"
              >
                <input type="hidden" name="lang" value={lang} />
                <button type="submit" className={subtleButtonClass}>
                  {t.refreshCategories}
                </button>
                <span className="text-xs text-muted">{t.refreshHelp}</span>
              </form>
            )}
            {resources.length === 0 ? (
              <p className="text-sm text-muted">{dict.resources.empty}</p>
            ) : (
              <div className="space-y-5">
                {groupByItemClass(resources, lang).map((group) => (
                  <section
                    key={group.key}
                    aria-label={group.subclassName ?? dict.resources.otherCategory}
                  >
                    <h3 className="border-b border-line pb-1 text-xs uppercase tracking-widest text-muted">
                      {group.subclassName ? (
                        <>
                          {group.className !== group.subclassName && (
                            <span className="text-muted">{group.className} · </span>
                          )}
                          <span className="text-fg">{group.subclassName}</span>
                        </>
                      ) : (
                        dict.resources.otherCategory
                      )}
                    </h3>
                    <ul className="divide-y divide-line">
                      {group.items.map((r) => (
                        <li
                          key={r.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm"
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            <ResourceIcon
                              icon={r.itemIcon}
                              href={r.itemId ? wowheadItemUrl(r.itemId, lang) : null}
                            />
                            {r.itemId ? (
                              <a
                                href={wowheadItemUrl(r.itemId, lang)}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-item-tooltip
                                className={`hover:underline ${qualityClass(r.itemQuality)}`}
                              >
                                {localizedName(r, lang)}
                              </a>
                            ) : (
                              localizedName(r, lang)
                            )}
                            <ResourceQuantity resource={r} dict={dict.resources} />
                          </span>
                          <span className="flex gap-2">
                            <Link
                              href={`/${lang}/admin/ressources?edit=${r.id}`}
                              className={subtleButtonClass}
                              aria-label={`${t.editLink} : ${localizedName(r, lang)}`}
                            >
                              {t.editLink}
                            </Link>
                            <form action={deleteResourceAction}>
                              <input type="hidden" name="lang" value={lang} />
                              <input type="hidden" name="id" value={r.id} />
                              <button
                                type="submit"
                                className={dangerButtonClass}
                                aria-label={`${t.delete} : ${localizedName(r, lang)}`}
                              >
                                {t.delete}
                              </button>
                            </form>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </Panel>
        </div>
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
