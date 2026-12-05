import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { PageShell } from "@/components/page-shell";
import { RosterBadges } from "@/components/roster-badges";
import { CharacterName, PageTitle, Panel } from "@/components/ui";
import { rankClass } from "@/lib/auth/rank-color";
import { classBySlug } from "@/lib/game/classes";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
import { blizzardCredentials } from "@/server/integrations/blizzard-token";
import { fetchCharacterAvatar } from "@/server/integrations/character-profile";
import { listRosterMembers } from "@/server/members/repository";

/**
 * Liste des membres de la guilde. Elle montre les pseudos Discord : réservée aux membres,
 * officiers et admins (jamais aux visiteurs ni aux candidats en attente).
 */
export default async function MembersPage({ params }: PageProps<"/[lang]/membres">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "member");
  const members = await listRosterMembers(db());
  const credentials = blizzardCredentials();
  const avatars = await Promise.all(
    members.map((m) => (m.main ? fetchCharacterAvatar(m.main, { credentials }) : null)),
  );
  const t = dict.members;

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/membres">
      <div className="space-y-6">
        <PageTitle eyebrow={t.count.replace("{count}", String(members.length))}>
          {t.title}
        </PageTitle>
        <p className="text-sm text-muted">{t.intro}</p>
        <Panel>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="font-mono text-xs uppercase tracking-widest text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-3">
                    {t.character}
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    {t.discord}
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    {t.rank}
                  </th>
                  <th scope="col" className="py-2">
                    {dict.rosters.list}
                  </th>
                </tr>
              </thead>
              <tbody>
                {members.map((m, index) => (
                  <tr key={m.id} className="border-b border-line last:border-b-0">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-3">
                        <Avatar
                          src={avatars[index]}
                          alt={dict.profile.avatarAlt.replace("{name}", m.main?.name ?? m.name)}
                        />
                        <div className="ml-[5px] space-y-[5px]">
                          <Link
                            href={`/${lang}/membres/${m.id}`}
                            className="block hover:underline"
                          >
                            {m.main ? (
                              <CharacterName
                                name={m.main.name}
                                classSlug={m.main.classSlug}
                                lang={lang}
                              />
                            ) : (
                              <span className="text-muted">{t.noCharacter}</span>
                            )}
                          </Link>
                          {m.main && (
                            <span className="block font-mono text-xs text-muted">
                              {classBySlug(m.main.classSlug)?.name[lang]} · {dict.account.level}{" "}
                              {m.main.level}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-muted">{m.name}</td>
                    <td
                      className={`py-3 pr-3 font-mono text-xs uppercase tracking-widest ${rankClass(m.role)}`}
                    >
                      {dict.roles[m.role]}
                    </td>
                    <td className="py-3">
                      <RosterBadges
                        rosters={m.rosters}
                        label={dict.rosters.badge}
                        listLabel={dict.rosters.list}
                        empty="—"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </PageShell>
  );
}
