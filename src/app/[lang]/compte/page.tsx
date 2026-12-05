import Link from "next/link";
import { headers } from "next/headers";
import { LinkBattlenetButton } from "@/components/auth-buttons";
import { PageShell } from "@/components/page-shell";
import { ProfessionsForm } from "@/components/professions-form";
import { RosterBadges } from "@/components/roster-badges";
import {
  buttonClass,
  CharacterName,
  classTextColor,
  inputClass,
  Notice,
  PageTitle,
  Panel,
} from "@/components/ui";
import { serverEnv } from "@/env";
import { classBySlug, defaultRole } from "@/lib/game/classes";
import { professionBySlug, sortProfessions } from "@/lib/game/professions";
import { findBattlenetAccount, getBattlenetAccessToken } from "@/server/auth/battlenet";
import { getViewAs, requirePageRole } from "@/server/auth/session";
import { listCharacters } from "@/server/characters/repository";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { fetchForeverCharacters, type ImportedCharacter } from "@/server/integrations/battlenet";
import { fetchCharacterProfile } from "@/server/integrations/character-profile";
import { listProfessions } from "@/server/professions/repository";
import { getUserRosters } from "@/server/rosters/repository";
import { saveCharactersAction, saveProfessionsAction } from "./actions";

export default async function AccountPage({ params, searchParams }: PageProps<"/[lang]/compte">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "pending");
  const { ok, error, bienvenue } = await searchParams;
  const env = serverEnv();
  const bnetReady = Boolean(env.BATTLENET_CLIENT_ID && env.BATTLENET_CLIENT_SECRET);
  const requestHeaders = await headers();

  // Pendant un aperçu, la session Battle.net est celle de l'admin : on ne l'utilise pas.
  const previewing = Boolean(await getViewAs());
  const bnetLinked = !previewing && Boolean(await findBattlenetAccount(requestHeaders));
  const database = db();
  const [saved, rosters, manualProfessions] = await Promise.all([
    listCharacters(database, user.id),
    getUserRosters(database, user.id),
    listProfessions(database, user.id),
  ]);
  const savedByBnet = new Map(saved.map((c) => [c.bnetId, c]));
  const main = saved.find((c) => c.isMain) ?? null;
  const mainClass = main ? classBySlug(main.classSlug) : undefined;

  // Avatar et métiers lus dans l'armurerie Battle.net (données publiques du main).
  const credentials =
    env.BATTLENET_CLIENT_ID && env.BATTLENET_CLIENT_SECRET
      ? { clientId: env.BATTLENET_CLIENT_ID, clientSecret: env.BATTLENET_CLIENT_SECRET }
      : null;
  const armory = main
    ? await fetchCharacterProfile({ name: main.name, realm: main.realm }, { credentials })
    : { avatarUrl: null, professions: null };
  const autoProfessions = armory.professions !== null;
  const professions = sortProfessions(armory.professions ?? manualProfessions);
  const p = dict.profile;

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
    <PageShell lang={lang} dict={dict} user={user} path="/compte">
      <div className="space-y-6">
        <PageTitle eyebrow={p.title}>{main?.name ?? user.name}</PageTitle>
        {bienvenue && (
          <Notice tone="ok">
            {(user.role === "pending" ? dict.account.welcomePending : dict.account.welcome).replace(
              "{name}",
              user.name,
            )}
          </Notice>
        )}
        {user.role === "pending" && (
          <div className="space-y-2">
            <Notice tone="info">
              {user.status === "kicked" ? dict.account.kicked : dict.account.pending}
            </Notice>
            <Link
              href={`/${lang}/candidature`}
              className="inline-block font-mono text-xs uppercase tracking-widest text-accent hover:underline"
            >
              {dict.account.applyLink}
            </Link>
          </div>
        )}
        {ok && <Notice tone="ok">{dict.account.saved}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}

        <section
          aria-label={p.title}
          className="grid gap-px border border-line bg-line md:grid-cols-[auto_1fr_1fr]"
        >
          <div className="flex items-center justify-center bg-surface p-4 sm:p-6">
            {armory.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- image distante, déjà à la bonne taille
              <img
                src={armory.avatarUrl}
                alt={p.avatarAlt.replace("{name}", main?.name ?? user.name)}
                width={84}
                height={84}
                className="size-21 border border-line-strong"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div
                role="img"
                aria-label={p.avatarAlt.replace("{name}", main?.name ?? user.name)}
                className={`flex size-21 items-center justify-center border border-line-strong font-display text-3xl uppercase ${
                  main ? classTextColor(main.classSlug) : "text-muted"
                }`}
              >
                {(main?.name ?? user.name).charAt(0)}
              </div>
            )}
          </div>
          <div className="space-y-3 bg-surface p-4 sm:p-6">
            <div>
              {main ? (
                <p className="font-display text-xl uppercase tracking-[0.2em]">
                  <CharacterName name={main.name} classSlug={main.classSlug} lang={lang} />
                </p>
              ) : (
                <p className="text-sm text-muted">{p.noMain}</p>
              )}
              {main && (
                <p className="mt-1 font-mono text-xs text-muted">
                  {[mainClass?.name[lang], `${dict.account.level} ${main.level}`, main.realm]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="font-mono text-xs uppercase tracking-widest text-muted">{p.rank}</dt>
              <dd>{dict.roles[user.role]}</dd>
              <dt className="font-mono text-xs uppercase tracking-widest text-muted">
                {p.discord}
              </dt>
              <dd className="font-mono text-xs">
                {user.name}
                <span className="block text-muted">{p.discordPrivate}</span>
              </dd>
              <dt className="font-mono text-xs uppercase tracking-widest text-muted">
                {dict.rosters.list}
              </dt>
              <dd>
                <RosterBadges
                  rosters={rosters}
                  label={dict.rosters.badge}
                  listLabel={dict.rosters.list}
                  empty={p.noRoster}
                />
              </dd>
            </dl>
          </div>
          <div className="space-y-3 bg-surface p-4 sm:p-6">
            <h2 className="font-display text-xs uppercase tracking-[0.25em]">{p.professions}</h2>
            {professions.length === 0 ? (
              <p className="text-sm text-muted">{p.noProfession}</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {professions.map((entry) => (
                  <li key={entry.slug} className="flex justify-between gap-3">
                    <span>{professionBySlug(entry.slug)?.name[lang] ?? entry.slug}</span>
                    {entry.skill !== null && (
                      <span className="font-mono text-xs text-muted">{entry.skill}/300</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="font-mono text-xs text-muted">
              {autoProfessions ? p.professionsAuto : p.professionsManual}
            </p>
            {!autoProfessions && (
              <ProfessionsForm
                action={saveProfessionsAction}
                lang={lang}
                current={manualProfessions}
                labels={{
                  edit: p.editProfessions,
                  primary: p.primary,
                  secondary: p.secondary,
                  skill: p.skill,
                  hint: p.professionsHint,
                  save: p.saveProfessions,
                }}
              />
            )}
          </div>
        </section>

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
                      callbackURL={`/${lang}/compte`}
                    />
                  )}
                </div>
              ) : (
                <LinkBattlenetButton label={dict.account.link} callbackURL={`/${lang}/compte`} />
              )}
            </Panel>

            <Panel title={dict.account.current}>
              {saved.length === 0 ? (
                <p className="text-sm text-muted">{dict.account.none}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {saved.map((c) => (
                    <li key={c.id} className="flex items-center justify-between py-2 text-sm">
                      <CharacterName name={c.name} classSlug={c.classSlug} lang={lang} />
                      <span className="font-mono text-xs text-muted">
                        {dict.combatRoles[c.role]}
                        {c.isMain && ` · ${dict.account.main}`}
                      </span>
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
      </div>
    </PageShell>
  );
}
