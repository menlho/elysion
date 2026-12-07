import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { RaidCountdown } from "@/components/raid-countdown";
import { RaidFields } from "@/components/raid-fields";
import { RaidGroups } from "@/components/raid-groups";
import { ShareRaidButton } from "@/components/share-raid-button";
import { buttonClass, CharacterName, inputClass, Notice, subtleButtonClass } from "@/components/ui";
import { hasRole } from "@/lib/auth/roles";
import { COMBAT_ROLES } from "@/lib/game/classes";
import { getRaidInstance } from "@/lib/game/raids";
import { groupLabels } from "@/lib/raids/import-labels";
import { loginPath, raidPath } from "@/lib/raids/links";
import { slotViews } from "@/lib/raids/slot-views";
import { canJoinRaid } from "@/lib/rosters";
import { formatRaidDate } from "@/lib/time";
import { getCurrentUser } from "@/server/auth/session";
import { listCharacters } from "@/server/characters/repository";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { listRosterMembers } from "@/server/members/repository";
import { getRaidSlots } from "@/server/raids/import";
import { getRaidWithRoster } from "@/server/raids/repository";
import {
  isRaidEnded,
  isSignupOpen,
  notSignedUp,
  SIGNUP_STATUSES,
  sortByRole,
  summarize,
} from "@/server/raids/rules";
import { signupAction, updateRaidFromCalendarAction } from "../actions";

const OTHER_STATUSES = SIGNUP_STATUSES.filter((s) => s !== "present");
// Noms à la suite, séparés par « , » (virgule ajoutée en CSS, sauf après le dernier).
const nameItem = "inline after:text-muted after:content-[',_'] last:after:content-none";

/** Une ligne du roster sous le tableau (bench, absents) : libellé, nombre, puis les noms à la suite. */
function RosterLine({
  label,
  count,
  children,
}: {
  label: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4 sm:px-6">
      <h3 className="flex shrink-0 justify-between gap-3 font-mono text-xs uppercase tracking-widest text-muted sm:w-40">
        <span>{label}</span>
        <span>{count}</span>
      </h3>
      <ul className="text-sm">{children}</ul>
    </section>
  );
}

const officerLink =
  "font-mono text-xs uppercase tracking-widest text-accent underline-offset-4 hover:underline";

/** Page détaillée d'un raid : inscription du personnage, roster, partage et édition (officiers). */
export default async function RaidPage({
  params,
  searchParams,
}: PageProps<"/[lang]/calendrier/[id]">) {
  const { lang, dict } = await resolveLang(params);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  // Visiteur : invité poliment à se connecter, puis ramené sur ce raid.
  const user = await getCurrentUser();
  if (!user) redirect(loginPath(lang, raidPath(lang, id)));
  if (!hasRole(user.role, "member")) redirect(`/${lang}/compte`);

  const database = db();
  const raid = await getRaidWithRoster(database, id);
  if (!raid) notFound();

  const { ok, updated, error, edit } = await searchParams;
  // L'édition n'est proposée qu'aux officiers et admins (rôle relu en base) ;
  // l'action serveur revérifie de toute façon le rôle.
  const canEdit = hasRole(user.role, "officer");
  const editing = canEdit && edit === "1";
  const [characters, members, slots] = await Promise.all([
    listCharacters(database, user.id),
    listRosterMembers(database),
    getRaidSlots(database, raid.id),
  ]);
  const now = new Date();
  const err = errorMessage(dict, error);
  const t = dict.calendar;

  const instance = getRaidInstance(raid.instanceSlug);
  const name = instance?.name ?? raid.instanceSlug;
  const date = formatRaidDate(raid.startsAt, lang);
  const raidLabel = `${name}, ${date}`;
  const summary = summarize(raid.roster);
  const needs = { tank: raid.needTank, heal: raid.needHeal, dps: raid.needDps };
  const mine = raid.roster.find((l) => l.userId === user.id);
  const mainId = characters.find((c) => c.isMain)?.id ?? characters[0]?.id;
  const open = isSignupOpen(raid, now);
  const myRosters = members.find((m) => m.id === user.id)?.rosters ?? [];
  const canSignUp = canJoinRaid(myRosters, instance?.size);
  // Seuls les joueurs affectés au roster de cette taille apparaissent dans ce raid.
  const inRoster = members.filter((m) => canJoinRaid(m.rosters, instance?.size));
  const missing = notSignedUp(
    inRoster,
    raid.roster.map((l) => l.userId),
  );
  const missingNamed = missing.filter((m) => m.main);
  const missingUnnamed = missing.length - missingNamed.length;
  const self = raidPath(lang, raid.id);
  // Tanks, puis heals, puis DPS (par nom dans chaque rôle).
  const roster = sortByRole(raid.roster);
  const present = roster.filter((l) => l.status === "present");

  return (
    <PageShell lang={lang} dict={dict} user={user} path={`/calendrier/${raid.id}`}>
      <div className="space-y-6">
        <Link href={`/${lang}/calendrier`} className={officerLink}>
          ← {t.back}
        </Link>
        {ok && <Notice tone="ok">{t.saved}</Notice>}
        {updated && <Notice tone="ok">{t.raidUpdated}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}
        {raid.status === "cancelled" && <Notice tone="error">{t.cancelledRaid}</Notice>}
        {raid.status === "scheduled" && isRaidEnded(raid, now) && (
          <Notice tone="info">{t.ended}</Notice>
        )}

        <article
          className={`border bg-surface ${editing ? "border-accent" : "border-line"}`}
          aria-labelledby="raid-title"
        >
          <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-4 py-5 sm:px-6">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">{t.title}</p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <h1
                  id="raid-title"
                  className="font-display text-2xl font-medium uppercase tracking-[0.25em] sm:text-3xl"
                >
                  {name}
                </h1>
                <ShareRaidButton
                  code={raid.shareCode}
                  raidLabel={raidLabel}
                  labels={{ share: t.share, copied: t.shareCopied, failed: t.shareFailed }}
                />
              </div>
              <p className="mt-2 font-mono text-sm text-muted first-letter:uppercase">
                {date} · {instance?.size} {t.players}
              </p>
              {raid.status === "scheduled" && (
                <RaidCountdown
                  startsAt={raid.startsAt.toISOString()}
                  now={now.getTime()}
                  labels={{
                    startsIn: t.countdownStartsIn,
                    started: t.countdownStarted,
                    day: t.countdownDay,
                  }}
                  className="mt-1"
                />
              )}
              {canEdit && !editing && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={`/${lang}/admin/raids/${raid.id}`} className={officerLink}>
                    {dict.composition.open}
                  </Link>
                  <span aria-hidden="true" className="h-3 w-px bg-line-strong" />
                  <Link
                    href={`${self}?edit=1`}
                    className={officerLink}
                    aria-label={`${t.edit} : ${raidLabel}`}
                  >
                    {t.edit}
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
                <Link href={self} className={subtleButtonClass}>
                  {t.cancelEdit}
                </Link>
              </div>
            </form>
          )}

          {raid.notes && !editing && (
            <p className="whitespace-pre-line border-b border-line px-4 py-3 text-sm text-muted sm:px-6">
              {raid.notes}
            </p>
          )}

          <div className="grid gap-px bg-line lg:grid-cols-[1fr_2fr]">
            <div className="bg-surface p-4 sm:p-6">
              <h2 id="my-signup" className="mb-3 font-display text-xs uppercase tracking-[0.25em]">
                {t.signup}
              </h2>
              {!open ? (
                <p className="font-mono text-sm text-warn">{t.closed}</p>
              ) : !canSignUp ? (
                <p className="text-sm text-muted">
                  {t.notInRoster.replace("{size}", String(instance?.size ?? ""))}
                </p>
              ) : characters.length === 0 ? (
                <Link href={`/${lang}/compte/parametres`} className="text-sm text-muted underline">
                  {t.noCharacter}
                </Link>
              ) : (
                <form action={signupAction} className="space-y-3">
                  <input type="hidden" name="lang" value={lang} />
                  <input type="hidden" name="eventId" value={raid.id} />
                  <label className="block text-xs uppercase tracking-widest text-muted">
                    {t.character}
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
                    <legend className="sr-only">{t.signup}</legend>
                    <div className="grid grid-cols-3 gap-px bg-line">
                      {SIGNUP_STATUSES.map((status) => (
                        <label
                          key={status}
                          className="flex cursor-pointer items-center justify-center bg-bg px-2 py-2 text-xs uppercase tracking-widest has-[:checked]:bg-accent has-[:checked]:text-bg has-[:focus-visible]:outline has-[:focus-visible]:outline-1 has-[:focus-visible]:outline-accent"
                        >
                          <input
                            type="radio"
                            name="status"
                            value={status}
                            required
                            defaultChecked={mine ? mine.status === status : status === "present"}
                            className="sr-only"
                          />
                          {dict.statuses[status]}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label className="block text-xs uppercase tracking-widest text-muted">
                    {t.comment}
                    <input
                      name="comment"
                      maxLength={200}
                      defaultValue={mine?.comment ?? ""}
                      className={`${inputClass} mt-1`}
                    />
                  </label>
                  <button type="submit" className={`${buttonClass} w-full`}>
                    {t.save}
                  </button>
                </form>
              )}
            </div>

            <div className="grid gap-px bg-line sm:grid-cols-[2fr_1fr]">
              <section className="bg-surface p-4 sm:p-6">
                <h2 className="sr-only">{t.signups}</h2>
                <h3 className="mb-3 flex justify-between font-mono text-xs uppercase tracking-widest text-muted">
                  <span>{dict.statuses.present}</span>
                  <span>{present.length}</span>
                </h3>
                {/* Les présents gardent la place : deux colonnes sur grand écran pour un raid 40, remplies de haut en bas pour garder l'ordre tanks, heals, DPS. */}
                <ul className="gap-x-8 text-sm xl:columns-2">
                  {present.map((l) => (
                    <li
                      key={l.userId}
                      className="mb-1 flex break-inside-avoid justify-between gap-2"
                    >
                      <CharacterName name={l.characterName} classSlug={l.classSlug} lang={lang} />
                      <span className="font-mono text-xs text-muted">
                        {dict.combatRoles[l.role]}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="bg-surface p-4 sm:p-6">
                <h3 className="mb-3 flex justify-between font-mono text-xs uppercase tracking-widest text-muted">
                  <span>{t.notSigned}</span>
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
                      {t.withoutCharacter.replace("{count}", String(missingUnnamed))}
                    </li>
                  )}
                </ul>
              </section>
            </div>
          </div>

          {/* Bench et absents : une ligne chacun, noms séparés par des virgules. */}
          <div className="divide-y divide-line border-t border-line">
            {OTHER_STATUSES.map((status) => {
              const lines = roster.filter((l) => l.status === status);
              return (
                <RosterLine key={status} label={dict.statuses[status]} count={lines.length}>
                  {lines.map((l) => (
                    <li key={l.userId} className={nameItem}>
                      <CharacterName name={l.characterName} classSlug={l.classSlug} lang={lang} />
                    </li>
                  ))}
                </RosterLine>
              );
            })}
          </div>
        </article>

        {slots.length > 0 && (
          <section aria-labelledby="raid-groups" className="space-y-3">
            <h2 id="raid-groups" className="font-display text-xs uppercase tracking-[0.25em]">
              {dict.raidGroups.title}
            </h2>
            <RaidGroups
              size={instance?.size ?? 40}
              slots={slotViews(slots, lang, dict.raidGroups.noAccount)}
              lang={lang}
              labels={groupLabels(dict)}
            />
          </section>
        )}
      </div>
    </PageShell>
  );
}
