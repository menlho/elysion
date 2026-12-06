import { hasRole } from "@/lib/auth/roles";
import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { RaidFields } from "@/components/raid-fields";
import { ShareRaidButton } from "@/components/share-raid-button";
import {
  buttonClass,
  CharacterName,
  inputClass,
  Notice,
  PageTitle,
  subtleButtonClass,
} from "@/components/ui";
import { COMBAT_ROLES } from "@/lib/game/classes";
import { canJoinRaid } from "@/lib/rosters";
import { getRaidInstance } from "@/lib/game/raids";
import { formatRaidDate } from "@/lib/time";
import { requirePageRole } from "@/server/auth/session";
import { listCharacters } from "@/server/characters/repository";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { listRosterMembers } from "@/server/members/repository";
import { listUpcomingRaids } from "@/server/raids/repository";
import { isSignupOpen, notSignedUp, SIGNUP_STATUSES, summarize } from "@/server/raids/rules";
import { signupAction, updateRaidFromCalendarAction } from "./actions";

const officerLink =
  "font-mono text-xs uppercase tracking-widest text-accent underline-offset-4 hover:underline";

export default async function CalendarPage({
  params,
  searchParams,
}: PageProps<"/[lang]/calendrier">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "member");
  const { ok, updated, error, edit } = await searchParams;
  // L'édition n'est proposée qu'aux officiers et admins (rôle relu en base) ;
  // l'action serveur revérifie de toute façon le rôle.
  const canEdit = hasRole(user.role, "officer");
  const editingId = canEdit && typeof edit === "string" ? edit : undefined;
  const database = db();
  const [raids, characters, members] = await Promise.all([
    listUpcomingRaids(database),
    listCharacters(database, user.id),
    listRosterMembers(database),
  ]);
  const now = new Date();
  const mainId = characters.find((c) => c.isMain)?.id ?? characters[0]?.id;
  const myRosters = members.find((m) => m.id === user.id)?.rosters ?? [];
  const err = errorMessage(dict, error);

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/calendrier">
      <div className="space-y-6">
        <PageTitle eyebrow={dict.calendar.timezone}>{dict.calendar.title}</PageTitle>
        {ok && <Notice tone="ok">{dict.calendar.saved}</Notice>}
        {updated && <Notice tone="ok">{dict.calendar.raidUpdated}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}
        {characters.length === 0 && (
          <Notice tone="info">
            <Link href={`/${lang}/compte`} className="underline">
              {dict.calendar.noCharacter}
            </Link>
          </Notice>
        )}
        {raids.length === 0 && <p className="text-sm text-muted">{dict.calendar.empty}</p>}

        {raids.map((raid) => {
          const instance = getRaidInstance(raid.instanceSlug);
          const summary = summarize(raid.roster);
          const mine = raid.roster.find((l) => l.userId === user.id);
          const open = isSignupOpen(raid, now);
          // Seuls les joueurs affectés au roster de cette taille apparaissent dans ce raid.
          const inRoster = members.filter((m) => canJoinRaid(m.rosters, instance?.size));
          const canSignUp = canJoinRaid(myRosters, instance?.size);
          const missing = notSignedUp(
            inRoster,
            raid.roster.map((l) => l.userId),
          );
          const missingNamed = missing.filter((m) => m.main);
          const missingUnnamed = missing.length - missingNamed.length;
          const needs = { tank: raid.needTank, heal: raid.needHeal, dps: raid.needDps };
          const editing = raid.id === editingId;
          const raidLabel = `${instance?.name ?? raid.instanceSlug}, ${formatRaidDate(raid.startsAt, lang)}`;

          return (
            <article
              key={raid.id}
              id={`raid-${raid.id}`}
              className={`scroll-mt-24 border bg-surface ${editing ? "border-accent" : "border-line"}`}
              aria-labelledby={`raid-title-${raid.id}`}
            >
              <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-4 sm:px-6">
                <div>
                  <div className="flex flex-wrap items-center gap-3">
                    <h2
                      id={`raid-title-${raid.id}`}
                      className="font-display text-lg uppercase tracking-[0.2em]"
                    >
                      {instance?.name ?? raid.instanceSlug}
                    </h2>
                    <ShareRaidButton
                      code={raid.shareCode}
                      raidLabel={raidLabel}
                      labels={{
                        share: dict.calendar.share,
                        copied: dict.calendar.shareCopied,
                        failed: dict.calendar.shareFailed,
                      }}
                    />
                  </div>
                  <p className="mt-1 font-mono text-sm text-muted first-letter:uppercase">
                    {formatRaidDate(raid.startsAt, lang)} · {instance?.size} {dict.calendar.players}
                  </p>
                  {canEdit && !editing && (
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <Link href={`/${lang}/admin/raids/${raid.id}`} className={officerLink}>
                        {dict.composition.open}
                      </Link>
                      <span aria-hidden="true" className="h-3 w-px bg-line-strong" />
                      <Link
                        href={`/${lang}/calendrier?edit=${raid.id}#raid-${raid.id}`}
                        className={officerLink}
                        aria-label={`${dict.calendar.edit} : ${raidLabel}`}
                      >
                        {dict.calendar.edit}
                      </Link>
                    </div>
                  )}
                </div>
                <dl className="flex gap-4 font-mono text-sm">
                  {COMBAT_ROLES.map((role) => (
                    <div key={role} className="text-center">
                      <dt className="text-xs uppercase tracking-widest text-muted">
                        {dict.combatRoles[role]}
                      </dt>
                      <dd
                        className={
                          summary.presentByRole[role] < needs[role] ? "text-warn" : "text-accent"
                        }
                      >
                        {summary.presentByRole[role]}/{needs[role]}
                      </dd>
                    </div>
                  ))}
                </dl>
              </header>

              {editing && (
                <form
                  action={updateRaidFromCalendarAction}
                  aria-label={`${dict.raidsAdmin.edit} : ${raidLabel}`}
                  className="animate-enter border-b border-accent bg-bg px-4 py-4 sm:px-6"
                >
                  <p className="mb-4 font-mono text-xs uppercase tracking-[0.3em] text-accent">
                    {dict.raidsAdmin.edit}
                  </p>
                  <input type="hidden" name="lang" value={lang} />
                  <input type="hidden" name="id" value={raid.id} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <RaidFields labels={dict.raidsAdmin} raid={raid} />
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="submit" className={buttonClass}>
                      {dict.raidsAdmin.submitEdit}
                    </button>
                    <Link
                      href={`/${lang}/calendrier#raid-${raid.id}`}
                      className={subtleButtonClass}
                    >
                      {dict.calendar.cancelEdit}
                    </Link>
                  </div>
                </form>
              )}

              {raid.notes && !editing && (
                <p className="border-b border-line px-4 py-3 text-sm text-muted sm:px-6">
                  {raid.notes}
                </p>
              )}

              <div className="grid gap-px bg-line lg:grid-cols-[1fr_2fr]">
                <div className="bg-surface p-4 sm:p-6">
                  <h3 className="mb-3 font-display text-xs uppercase tracking-[0.25em]">
                    {dict.calendar.signup}
                  </h3>
                  {!open ? (
                    <p className="font-mono text-sm text-warn">{dict.calendar.closed}</p>
                  ) : !canSignUp ? (
                    <p className="text-sm text-muted">
                      {dict.calendar.notInRoster.replace("{size}", String(instance?.size ?? ""))}
                    </p>
                  ) : characters.length === 0 ? (
                    <p className="text-sm text-muted">{dict.calendar.noCharacter}</p>
                  ) : (
                    <form action={signupAction} className="space-y-3">
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="eventId" value={raid.id} />
                      <label className="block text-xs uppercase tracking-widest text-muted">
                        {dict.calendar.character}
                        <select
                          name="characterId"
                          defaultValue={mine?.characterId ?? mainId}
                          className={`${inputClass} mt-1`}
                        >
                          {characters.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} · {dict.combatRoles[c.role]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <fieldset>
                        <legend className="sr-only">{dict.calendar.signup}</legend>
                        <div className="grid grid-cols-3 gap-px bg-line">
                          {SIGNUP_STATUSES.map((status) => (
                            <label
                              key={status}
                              className="flex cursor-pointer items-center justify-center bg-bg px-2 py-2 text-xs uppercase tracking-widest has-[:checked]:bg-accent has-[:checked]:text-bg"
                            >
                              <input
                                type="radio"
                                name="status"
                                value={status}
                                required
                                defaultChecked={
                                  mine ? mine.status === status : status === "present"
                                }
                                className="sr-only"
                              />
                              {dict.statuses[status]}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                      <label className="block text-xs uppercase tracking-widest text-muted">
                        {dict.calendar.comment}
                        <input
                          name="comment"
                          maxLength={200}
                          defaultValue={mine?.comment ?? ""}
                          className={`${inputClass} mt-1`}
                        />
                      </label>
                      <button type="submit" className={`${buttonClass} w-full`}>
                        {dict.calendar.save}
                      </button>
                    </form>
                  )}
                </div>

                <div className="grid gap-px bg-line sm:grid-cols-2 xl:grid-cols-4">
                  {SIGNUP_STATUSES.map((status) => {
                    const lines = raid.roster.filter((l) => l.status === status);
                    return (
                      <section key={status} className="bg-surface p-4">
                        <h3 className="mb-2 flex justify-between font-mono text-xs uppercase tracking-widest text-muted">
                          <span>{dict.statuses[status]}</span>
                          <span>{lines.length}</span>
                        </h3>
                        <ul className="space-y-1 text-sm">
                          {lines.map((l) => (
                            <li key={l.userId} className="flex justify-between gap-2">
                              <CharacterName
                                name={l.characterName}
                                classSlug={l.classSlug}
                                lang={lang}
                              />
                              <span className="font-mono text-xs text-muted">
                                {dict.combatRoles[l.role]}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                  <section className="bg-surface p-4">
                    <h3 className="mb-2 flex justify-between font-mono text-xs uppercase tracking-widest text-muted">
                      <span>{dict.calendar.notSigned}</span>
                      <span>{missing.length}</span>
                    </h3>
                    <ul className="space-y-1 text-sm">
                      {missingNamed.map((m) =>
                        m.main ? (
                          <li key={m.id}>
                            <CharacterName
                              name={m.main.name}
                              classSlug={m.main.classSlug}
                              lang={lang}
                            />
                          </li>
                        ) : null,
                      )}
                      {missingUnnamed > 0 && (
                        <li className="text-xs text-muted">
                          {dict.calendar.withoutCharacter.replace(
                            "{count}",
                            String(missingUnnamed),
                          )}
                        </li>
                      )}
                    </ul>
                  </section>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </PageShell>
  );
}
