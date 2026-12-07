import { headers } from "next/headers";
import { AccountDataControls } from "@/components/account-data-controls";
import { LinkBattlenetButton } from "@/components/auth-buttons";
import { PageShell } from "@/components/page-shell";
import { ProfessionsForm } from "@/components/professions-form";
import { CharacterRoleForm } from "@/components/character-role-form";
import { buttonClass, CharacterName, inputClass, Notice, PageTitle, Panel } from "@/components/ui";
import { adminDiscordIds, serverEnv } from "@/env";
import { DELETE_CONFIRMATION } from "@/lib/account/schema";
import { classBySlug, defaultRole } from "@/lib/game/classes";
import { findBattlenetAccount, getBattlenetAccessToken } from "@/server/auth/battlenet";
import { getViewAs, requirePageRole } from "@/server/auth/session";
import { listCharacters } from "@/server/characters/repository";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { fetchForeverCharacters, type ImportedCharacter } from "@/server/integrations/battlenet";
import { fetchCharacterProfile } from "@/server/integrations/character-profile";
import { blizzardCredentials } from "@/server/integrations/blizzard-token";
import { findOwnerIds } from "@/server/members/owners";
import { loadProfile } from "@/server/profile/repository";
import { getContactEmail } from "@/server/settings/repository";
import {
  deleteAccountAction,
  saveCharactersAction,
  saveProfessionsAction,
  setContactEmailAction,
  setOwnCharacterRoleAction,
  unlinkBattlenetAction,
} from "../actions";

/** Paramètres du compte : métiers, liaison Battle.net et choix des personnages. */
export default async function SettingsPage({
  params,
  searchParams,
}: PageProps<"/[lang]/compte/parametres">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "pending");
  const { ok, delie, contact, error } = await searchParams;
  const env = serverEnv();
  const bnetReady = Boolean(env.BATTLENET_CLIENT_ID && env.BATTLENET_CLIENT_SECRET);
  const requestHeaders = await headers();

  // Pendant un aperçu, la session Battle.net est celle de l'admin : on ne l'utilise pas.
  const previewing = Boolean(await getViewAs());
  const bnetLinked = !previewing && Boolean(await findBattlenetAccount(requestHeaders));
  const database = db();
  const credentials = blizzardCredentials();
  const [saved, profile, owners] = await Promise.all([
    listCharacters(database, user.id),
    loadProfile(database, user, (main) => fetchCharacterProfile(main, { credentials })),
    findOwnerIds(database, adminDiscordIds(env)),
  ]);
  // Compte admin protégé (identifiant Discord dans ADMIN_DISCORD_IDS), jamais pendant un aperçu.
  const isOwner = !previewing && owners.has(user.id);
  const contactEmail = isOwner ? await getContactEmail(database) : null;
  const p = dict.profile;
  const savedByBnet = new Map(saved.map((c) => [c.bnetId, c]));

  let imported: ImportedCharacter[] | null = null;
  let apiError = false;
  if (bnetLinked) {
    try {
      const token = await getBattlenetAccessToken(requestHeaders);
      imported = await fetchForeverCharacters(token, {
        locale: lang === "fr" ? "fr_FR" : "en_GB",
      });
    } catch {
      apiError = true;
    }
  }

  const err = errorMessage(dict, error);

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/compte/parametres">
      <div className="space-y-6">
        <PageTitle eyebrow={dict.settings.eyebrow}>{dict.settings.title}</PageTitle>
        {ok && <Notice tone="ok">{dict.account.saved}</Notice>}
        {contact && <Notice tone="ok">{dict.dataControls.contactSaved}</Notice>}
        {delie && (
          <Notice tone="ok">
            {dict.dataControls.unlinked} {dict.dataControls.bnetRevokeHint}
          </Notice>
        )}
        {err && <Notice tone="error">{err}</Notice>}

        <Panel title={p.professions}>
          {profile.autoProfessions ? (
            <p className="text-sm text-muted">{p.professionsAuto}</p>
          ) : (
            <ProfessionsForm
              action={saveProfessionsAction}
              lang={lang}
              current={profile.manualProfessions}
              labels={{
                primary: p.primary,
                secondary: p.secondary,
                skill: p.skill,
                hint: p.professionsManual,
                save: p.saveProfessions,
              }}
            />
          )}
        </Panel>

        <h2 className="font-display text-sm uppercase tracking-[0.25em]">{p.characters}</h2>
        <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
          <div className="space-y-6">
            <Panel title={dict.account.step1}>
              {previewing ? (
                <Notice tone="info">{dict.preview.bnetDisabled}</Notice>
              ) : !bnetReady ? (
                <Notice tone="info">{dict.account.bnetUnavailable}</Notice>
              ) : bnetLinked ? (
                <div className="space-y-4">
                  <p className="font-mono text-sm text-accent">{dict.account.linked}</p>
                  {apiError && (
                    <LinkBattlenetButton
                      label={dict.account.relink}
                      callbackURL={`/${lang}/compte/parametres`}
                    />
                  )}
                </div>
              ) : (
                <LinkBattlenetButton
                  label={dict.account.link}
                  callbackURL={`/${lang}/compte/parametres`}
                />
              )}
            </Panel>

            <Panel title={dict.account.current}>
              {saved.length === 0 ? (
                <p className="text-sm text-muted">{dict.account.none}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {saved.map((c) => (
                    <li
                      key={c.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                    >
                      <span>
                        <CharacterName name={c.name} classSlug={c.classSlug} lang={lang} />
                        {c.isMain && (
                          <span className="font-mono text-xs text-muted">
                            {` · ${dict.account.main}`}
                          </span>
                        )}
                      </span>
                      <CharacterRoleForm
                        action={setOwnCharacterRoleAction}
                        lang={lang}
                        characterId={c.id}
                        characterName={c.name}
                        classSlug={c.classSlug}
                        role={c.role}
                        labels={{
                          role: dict.account.combatRole,
                          apply: dict.account.applyRole,
                          roles: dict.combatRoles,
                        }}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <Panel title={dict.account.step2}>
            {!bnetLinked ? (
              <p className="text-sm text-muted">{dict.account.link}</p>
            ) : apiError ? (
              <Notice tone="error">{dict.account.apiError}</Notice>
            ) : !imported || imported.length === 0 ? (
              <Notice tone="info">{dict.account.noCharacters}</Notice>
            ) : (
              <form action={saveCharactersAction} className="space-y-4">
                <input type="hidden" name="lang" value={lang} />
                <p className="text-sm text-muted">{dict.account.pick}</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="font-mono text-xs uppercase tracking-widest text-muted">
                      <tr className="border-b border-line">
                        <th className="py-2 pr-2" scope="col">
                          <span className="sr-only">✓</span>
                        </th>
                        <th className="py-2 pr-2" scope="col">
                          {dict.calendar.character}
                        </th>
                        <th className="py-2 pr-2" scope="col">
                          {dict.account.level}
                        </th>
                        <th className="py-2 pr-2" scope="col">
                          {dict.account.role}
                        </th>
                        <th className="py-2" scope="col">
                          {dict.account.main}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {imported.map((c, index) => {
                        const existing = savedByBnet.get(c.bnetId);
                        const wowClass = classBySlug(c.classSlug);
                        const id = `char-${c.bnetId}`;
                        return (
                          <tr key={c.bnetId} className="border-b border-line">
                            <td className="py-2 pr-2">
                              <input
                                id={id}
                                type="checkbox"
                                name="character"
                                value={c.bnetId}
                                defaultChecked={Boolean(existing)}
                                className="size-4 accent-[#5bd6a8]"
                              />
                            </td>
                            <td className="py-2 pr-2">
                              <label htmlFor={id}>
                                <CharacterName name={c.name} classSlug={c.classSlug} lang={lang} />
                                {c.surname && <span className="text-muted"> {c.surname}</span>}
                                <span className="block font-mono text-xs text-muted">
                                  {wowClass?.name[lang]}
                                  {c.realm && ` · ${c.realm}`}
                                </span>
                              </label>
                            </td>
                            <td className="py-2 pr-2 font-mono">{c.level}</td>
                            <td className="py-2 pr-2">
                              <select
                                name={`role-${c.bnetId}`}
                                aria-label={`${dict.account.role} ${c.name}`}
                                defaultValue={existing?.role ?? defaultRole(c.classSlug)}
                                className={inputClass}
                              >
                                {wowClass?.roles.map((r) => (
                                  <option key={r} value={r}>
                                    {dict.combatRoles[r]}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2">
                              <input
                                type="radio"
                                name="main"
                                value={c.bnetId}
                                aria-label={`${dict.account.main} ${c.name}`}
                                defaultChecked={existing ? existing.isMain : index === 0}
                                className="size-4 accent-[#5bd6a8]"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <button type="submit" className={buttonClass}>
                  {dict.account.save}
                </button>
              </form>
            )}
          </Panel>
        </div>

        {contactEmail !== null && (
          <Panel title={dict.dataControls.contactTitle} id="contact">
            <form action={setContactEmailAction} className="max-w-md space-y-3 text-sm">
              <input type="hidden" name="lang" value={lang} />
              <p className="text-muted">{dict.dataControls.contactBody}</p>
              <label className="block space-y-1">
                <span>{dict.dataControls.contactLabel}</span>
                <input
                  type="email"
                  name="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  defaultValue={contactEmail}
                  className={inputClass}
                />
              </label>
              <button type="submit" className={buttonClass}>
                {dict.dataControls.contactSave}
              </button>
            </form>
          </Panel>
        )}

        <Panel title={dict.dataControls.title} id="mes-donnees">
          {previewing ? (
            <Notice tone="info">{dict.dataControls.previewDisabled}</Notice>
          ) : (
            <AccountDataControls
              lang={lang}
              bnetLinked={bnetLinked}
              confirmWord={DELETE_CONFIRMATION[lang]}
              unlinkAction={unlinkBattlenetAction}
              deleteAction={deleteAccountAction}
              labels={dict.dataControls}
            />
          )}
        </Panel>
      </div>
    </PageShell>
  );
}
