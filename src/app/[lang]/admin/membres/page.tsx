import { BackToPanel } from "@/components/back-to-panel";
import { PageShell } from "@/components/page-shell";
import {
  CharacterName,
  dangerButtonClass,
  inputClass,
  Notice,
  PageTitle,
  Panel,
  subtleButtonClass,
} from "@/components/ui";
import { CharacterRoleForm } from "@/components/character-role-form";
import { RosterBadges } from "@/components/roster-badges";
import { adminDiscordIds, serverEnv } from "@/env";
import { findOwnerIds } from "@/server/members/owners";
import {
  canAssignRole,
  canModerate,
  hasRole,
  moderationActionsFor,
  USER_ROLES,
} from "@/lib/auth/roles";
import { ROSTER_SIZES } from "@/lib/rosters";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { listAllUsers } from "@/server/members/repository";
import {
  eraseBannedAction,
  moderateAction,
  setCharacterRoleAction,
  setRoleAction,
  setRostersAction,
} from "./actions";

export default async function MembersAdminPage({
  params,
  searchParams,
}: PageProps<"/[lang]/admin/membres">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "officer");
  const { ok, error } = await searchParams;
  const database = db();
  const [users, owners] = await Promise.all([
    listAllUsers(database),
    findOwnerIds(database, adminDiscordIds(serverEnv())),
  ]);
  const err = errorMessage(dict, error);
  const t = dict.membersAdmin;

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/admin/membres">
      <div className="space-y-6">
        <BackToPanel lang={lang} label={dict.panel.back} />
        <PageTitle eyebrow={dict.nav.admin}>{t.title}</PageTitle>
        <p className="text-sm text-muted">{t.intro}</p>
        <p className="text-xs text-muted">{t.moderationHelp}</p>
        <p className="text-xs text-muted">{t.combatRoleHelp}</p>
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
                    actorIsOwner: owners.has(user.id),
                    targetIsOwner: owners.has(u.id),
                  }),
              );
              const editable = u.status === "active" && options.length > 1;
              const sanctions = canModerate({
                actorId: user.id,
                actorRole: user.role,
                targetId: u.id,
                targetRole: u.role,
                targetIsOwner: owners.has(u.id),
              })
                ? moderationActionsFor(u.status)
                : [];
              return (
                <li key={u.id} className="space-y-3 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm">
                        <span className="font-mono text-xs uppercase tracking-widest text-muted">
                          {t.discord}{" "}
                        </span>
                        {u.name}
                        {u.id === user.id && <span className="text-muted"> ({t.you})</span>}
                        {u.status !== "active" && (
                          <span className="ml-2 border border-warn px-1.5 py-0.5 font-mono text-xs uppercase tracking-widest text-warn">
                            {t.statuses[u.status]}
                          </span>
                        )}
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
                  </div>
                  {u.status === "active" && hasRole(u.role, "member") && u.main && (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-xs uppercase tracking-widest text-muted">
                        {t.combatRole}
                      </span>
                      <CharacterRoleForm
                        action={setCharacterRoleAction}
                        lang={lang}
                        characterId={u.main.id}
                        characterName={u.main.name}
                        classSlug={u.main.classSlug}
                        role={u.main.role}
                        labels={{ role: t.combatRole, apply: t.apply, roles: dict.combatRoles }}
                      />
                    </div>
                  )}
                  {u.status === "active" && hasRole(u.role, "member") && (
                    <form
                      action={setRostersAction}
                      className="flex flex-wrap items-center gap-x-4 gap-y-2"
                    >
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="userId" value={u.id} />
                      <fieldset className="flex flex-wrap items-center gap-3">
                        <legend className="sr-only">
                          {t.rostersOf.replace("{name}", u.main?.name ?? u.name)}
                        </legend>
                        <span
                          aria-hidden="true"
                          className="font-mono text-xs uppercase tracking-widest text-muted"
                        >
                          {t.rosters}
                        </span>
                        {ROSTER_SIZES.map((size) => (
                          <label key={size} className="flex items-center gap-1.5 font-mono text-xs">
                            <input
                              type="checkbox"
                              name="roster"
                              value={size}
                              defaultChecked={u.rosters.includes(size)}
                              className="size-4 accent-[#5bd6a8]"
                            />
                            {size}
                          </label>
                        ))}
                      </fieldset>
                      <button
                        type="submit"
                        className={subtleButtonClass}
                        aria-label={`${t.saveRosters} : ${u.main?.name ?? u.name}`}
                      >
                        {t.saveRosters}
                      </button>
                      <RosterBadges
                        rosters={u.rosters}
                        label={dict.rosters.badge}
                        listLabel={dict.rosters.list}
                      />
                    </form>
                  )}
                  {sanctions.length > 0 && (
                    <details key={u.status} className="group">
                      <summary className="cursor-pointer font-mono text-xs uppercase tracking-widest text-muted hover:text-fg">
                        {t.moderation}
                        <span className="sr-only"> : {u.name}</span>
                      </summary>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {sanctions.map((action) => (
                          <form key={action} action={moderateAction}>
                            <input type="hidden" name="lang" value={lang} />
                            <input type="hidden" name="userId" value={u.id} />
                            <input type="hidden" name="action" value={action} />
                            <button
                              type="submit"
                              className={
                                action === "reinstate" ? subtleButtonClass : dangerButtonClass
                              }
                              aria-label={`${t[action]} : ${u.name}`}
                            >
                              {t[action]}
                            </button>
                          </form>
                        ))}
                      </div>
                      {user.role === "admin" && u.status === "banned" && (
                        <form action={eraseBannedAction} className="mt-3 space-y-2 text-xs">
                          <input type="hidden" name="lang" value={lang} />
                          <input type="hidden" name="userId" value={u.id} />
                          <p className="text-muted">{t.eraseHelp}</p>
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              name="confirm"
                              required
                              className="size-4 accent-warn"
                            />
                            <span>{t.eraseConfirm}</span>
                          </label>
                          <button
                            type="submit"
                            className={dangerButtonClass}
                            aria-label={`${t.erase} : ${u.name}`}
                          >
                            {t.erase}
                          </button>
                        </form>
                      )}
                    </details>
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
