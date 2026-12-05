import type { ReactNode } from "react";
import { Avatar } from "@/components/avatar";
import { RosterBadges } from "@/components/roster-badges";
import { CharacterName } from "@/components/ui";
import { rankClass } from "@/lib/auth/rank-color";
import { classBySlug } from "@/lib/game/classes";
import { MAX_SKILL, professionBySlug } from "@/lib/game/professions";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { Profile } from "@/server/profile/repository";

/** Carte de profil : avatar, main, rang, Discord, rosters et métiers. */
export function ProfileCard({
  lang,
  dict,
  profile,
  own,
  professionsForm,
}: {
  lang: Locale;
  dict: Dictionary;
  profile: Profile;
  /** Profil du joueur connecté : textes à la deuxième personne. */
  own: boolean;
  professionsForm?: ReactNode;
}) {
  const p = dict.profile;
  const { main } = profile;
  const display = main?.name ?? profile.name;
  return (
    <section
      aria-label={p.title}
      className="grid gap-px border border-line bg-line md:grid-cols-[auto_1fr_1fr]"
    >
      <div className="flex items-start justify-center bg-surface p-4 sm:p-6">
        <Avatar src={profile.avatarUrl} alt={p.avatarAlt.replace("{name}", display)} size="lg" />
      </div>
      <div className="space-y-3 bg-surface p-4 sm:p-6">
        <div>
          {main ? (
            <p className="font-display text-xl uppercase tracking-[0.2em]">
              <CharacterName name={main.name} classSlug={main.classSlug} lang={lang} />
            </p>
          ) : (
            <p className="text-sm text-muted">{own ? p.noMain : p.noMainOther}</p>
          )}
          {main && (
            <p className="mt-1 font-mono text-xs text-muted">
              {[
                classBySlug(main.classSlug)?.name[lang],
                `${dict.account.level} ${main.level}`,
                main.realm,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="font-mono text-xs uppercase tracking-widest text-muted">{p.rank}</dt>
          <dd className={rankClass(profile.role)}>{dict.roles[profile.role]}</dd>
          <dt className="font-mono text-xs uppercase tracking-widest text-muted">{p.discord}</dt>
          <dd className="font-mono text-xs">
            {profile.name}
            <span className="block text-muted">{p.discordPrivate}</span>
          </dd>
          <dt className="font-mono text-xs uppercase tracking-widest text-muted">
            {dict.rosters.list}
          </dt>
          <dd>
            <RosterBadges
              rosters={profile.rosters}
              label={dict.rosters.badge}
              listLabel={dict.rosters.list}
              empty={p.noRoster}
            />
          </dd>
        </dl>
      </div>
      <div className="space-y-3 bg-surface p-4 sm:p-6">
        <h2 className="font-display text-xs uppercase tracking-[0.25em]">{p.professions}</h2>
        {profile.professions.length === 0 ? (
          <p className="text-sm text-muted">{p.noProfession}</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {profile.professions.map((entry) => (
              <li key={entry.slug} className="flex justify-between gap-3">
                <span>{professionBySlug(entry.slug)?.name[lang] ?? entry.slug}</span>
                {entry.skill !== null && (
                  <span className="font-mono text-xs text-muted">
                    {entry.skill}/{MAX_SKILL}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {own && (
          <p className="font-mono text-xs text-muted">
            {profile.autoProfessions ? p.professionsAuto : p.professionsManual}
          </p>
        )}
        {!profile.autoProfessions && professionsForm}
      </div>
    </section>
  );
}
