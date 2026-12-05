import { BackToPanel } from "@/components/back-to-panel";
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
import { WOW_CLASSES } from "@/lib/game/classes";
import { requireRealAdminPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { listTestAccounts, listViewableUsers } from "@/server/view-as/repository";
import { createTestAccountAction, deleteTestAccountAction, startViewAsAction } from "./actions";

const label = "block text-xs uppercase tracking-widest text-muted";

export default async function PreviewAdminPage({
  params,
  searchParams,
}: PageProps<"/[lang]/admin/apercu">) {
  const { lang, dict } = await resolveLang(params);
  const admin = await requireRealAdminPage(lang);
  const { ok, error } = await searchParams;
  const err = errorMessage(dict, error);
  const t = dict.preview;
  const [testAccounts, users] = await Promise.all([
    listTestAccounts(db()),
    listViewableUsers(db(), admin.id),
  ]);

  return (
    <PageShell lang={lang} dict={dict} user={admin} path="/admin/apercu">
      <div className="space-y-6">
        <BackToPanel lang={lang} label={dict.panel.back} />
        <PageTitle eyebrow={dict.nav.admin}>{t.title}</PageTitle>
        <p className="text-sm text-muted">{t.intro}</p>
        {ok && <Notice tone="ok">{t.saved}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title={t.viewTitle}>
            <p className="mb-4 text-sm text-muted">{t.viewHelp}</p>
            <form action={startViewAsAction} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="lang" value={lang} />
              <label className={`${label} min-w-48 flex-1`}>
                {t.target}
                <select name="target" required className={`${inputClass} mt-1`}>
                  <option value="visitor">{t.visitor}</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {dict.roles[u.role]}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className={buttonClass}>
                {t.view}
              </button>
            </form>
          </Panel>

          <Panel title={t.createTitle}>
            <p className="mb-4 text-sm text-muted">{t.createHelp}</p>
            <form action={createTestAccountAction} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="lang" value={lang} />
              <label className={label}>
                {t.name}
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={32}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <label className={label}>
                {t.characterName}
                <input
                  name="characterName"
                  required
                  minLength={2}
                  maxLength={25}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <label className={label}>
                {t.class}
                <select name="classSlug" required className={`${inputClass} mt-1`}>
                  {WOW_CLASSES.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name[lang]}
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                {dict.account.role}
                <select name="role" required className={`${inputClass} mt-1`}>
                  {(["tank", "heal", "dps"] as const).map((r) => (
                    <option key={r} value={r}>
                      {dict.combatRoles[r]}
                    </option>
                  ))}
                </select>
              </label>
              <div className="sm:col-span-2">
                <button type="submit" className={buttonClass}>
                  {t.create}
                </button>
              </div>
            </form>
          </Panel>
        </div>

        <Panel title={t.listTitle}>
          {testAccounts.length === 0 ? (
            <p className="text-sm text-muted">{t.empty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {testAccounts.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <span>
                    {a.name}
                    <span className="ml-2 font-mono text-xs uppercase tracking-widest text-muted">
                      {dict.roles[a.role]}
                    </span>
                  </span>
                  <span className="flex gap-2">
                    <form action={startViewAsAction}>
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="target" value={a.id} />
                      <button
                        type="submit"
                        className={subtleButtonClass}
                        aria-label={`${t.pilot} : ${a.name}`}
                      >
                        {t.pilot}
                      </button>
                    </form>
                    <form action={deleteTestAccountAction}>
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="userId" value={a.id} />
                      <button
                        type="submit"
                        className={dangerButtonClass}
                        aria-label={`${t.delete} : ${a.name}`}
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
    </PageShell>
  );
}
