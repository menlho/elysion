import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import {
  buttonClass,
  dangerButtonClass,
  inputClass,
  Notice,
  PageTitle,
  Panel,
  subtleButtonClass,
} from "@/components/ui";
import { RESOURCE_CATEGORIES, wowheadItemUrl } from "@/lib/resources/schema";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { listResources } from "@/server/resources/repository";
import { deleteResourceAction, saveResourceAction } from "./actions";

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
  const c = dict.resources.categories;

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/admin/ressources">
      <div className="space-y-6">
        <PageTitle eyebrow={dict.nav.admin}>{t.title}</PageTitle>
        {ok && <Notice tone="ok">{t.saved}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}

        <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
          <Panel title={editing ? t.edit : t.create}>
            <form action={saveResourceAction} className="space-y-4" key={editing?.id ?? "new"}>
              <input type="hidden" name="lang" value={lang} />
              {editing && <input type="hidden" name="id" value={editing.id} />}
              <label className={label}>
                {t.category}
                <select
                  name="category"
                  required
                  defaultValue={editing?.category}
                  className={`${inputClass} mt-1`}
                >
                  {RESOURCE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {c[cat]}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                {t.name}
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={80}
                  defaultValue={editing?.name}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <div>
                <label htmlFor="itemId" className={label}>
                  {t.itemId}
                </label>
                <p id="itemId-hint" className="mt-1 text-xs text-muted">
                  {t.itemIdHint}
                </p>
                <input
                  id="itemId"
                  name="itemId"
                  aria-describedby="itemId-hint"
                  maxLength={200}
                  defaultValue={editing?.itemId ?? undefined}
                  className={`${inputClass} mt-1 font-mono`}
                />
              </div>
              <label className={label}>
                {t.note}
                <input
                  name="note"
                  maxLength={200}
                  defaultValue={editing?.note ?? undefined}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <label className={label}>
                {t.sortOrder}
                <input
                  type="number"
                  name="sortOrder"
                  min={0}
                  max={999}
                  defaultValue={editing?.sortOrder ?? 0}
                  className={`${inputClass} mt-1 font-mono`}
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
            {resources.length === 0 ? (
              <p className="text-sm text-muted">{dict.resources.empty}</p>
            ) : (
              <ul className="divide-y divide-line">
                {resources.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm"
                  >
                    <span>
                      <span className="mr-2 font-mono text-xs uppercase tracking-widest text-muted">
                        {c[r.category]}
                      </span>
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
                        r.name
                      )}
                    </span>
                    <span className="flex gap-2">
                      <Link
                        href={`/${lang}/admin/ressources?edit=${r.id}`}
                        className={subtleButtonClass}
                        aria-label={`${t.editLink} : ${r.name}`}
                      >
                        {t.editLink}
                      </Link>
                      <form action={deleteResourceAction}>
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="id" value={r.id} />
                        <button
                          type="submit"
                          className={dangerButtonClass}
                          aria-label={`${t.delete} : ${r.name}`}
                        >
                          {t.delete}
                        </button>
                      </form>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </PageShell>
  );
}
