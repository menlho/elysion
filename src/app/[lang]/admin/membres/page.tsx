import { PageShell } from "@/components/page-shell";
import {
  CharacterName,
  inputClass,
  Notice,
  PageTitle,
  Panel,
  subtleButtonClass,
} from "@/components/ui";
import { canAssignRole, USER_ROLES } from "@/lib/auth/roles";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { listAllUsers } from "@/server/members/repository";
import { setRoleAction } from "./actions";

export default async function MembersAdminPage({
  params,
  searchParams,
}: PageProps<"/[lang]/admin/membres">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "officer");
  const { ok, error } = await searchParams;
  const users = await listAllUsers(db());
  const err = errorMessage(dict, error);
  const t = dict.membersAdmin;

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/admin/membres">
      <div className="space-y-6">
        <PageTitle eyebrow={dict.nav.admin}>{t.title}</PageTitle>
        <p className="text-sm text-muted">{t.intro}</p>
        {ok && <Notice tone="ok">{t.saved}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}

        <Panel>
          <ul className="divide-y divide-line">
            {users.map((u) => {
              const options = USER_ROLES.filter(
                (role) =>
                  role === u.role ||
                  canAssignRole({
                    actorId: user.id,
                    actorRole: user.role,
                    targetId: u.id,
                    targetRole: u.role,
                    newRole: role,
                  }),
              );
              const editable = options.length > 1;
              return (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm">
                      {u.name}
                      {u.id === user.id && <span className="text-muted"> ({t.you})</span>}
                    </p>
                    <p className="font-mono text-xs text-muted">
                      {u.main ? (
                        <CharacterName
                          name={u.main.name}
                          classSlug={u.main.classSlug}
                          lang={lang}
                        />
                      ) : (
                        "—"
                      )}
                    </p>
                  </div>
                  {editable ? (
                    <form action={setRoleAction} className="flex items-center gap-2">
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="userId" value={u.id} />
                      <select
                        name="role"
                        defaultValue={u.role}
                        aria-label={`${t.role} ${u.name}`}
                        className={inputClass}
                      >
                        {options.map((role) => (
                          <option key={role} value={role}>
                            {dict.roles[role]}
                          </option>
                        ))}
                      </select>
                      <button type="submit" className={subtleButtonClass}>
                        {t.apply}
                      </button>
                    </form>
                  ) : (
                    <span className="font-mono text-xs uppercase tracking-widest text-muted">
                      {dict.roles[u.role]}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </PageShell>
  );
}
