import Link from "next/link";
import { notFound } from "next/navigation";
import { ArmorySection } from "@/components/armory-section";
import { PageShell } from "@/components/page-shell";
import { ProfileCard } from "@/components/profile-card";
import { WowheadTooltips } from "@/components/wowhead-tooltips";
import { PageTitle } from "@/components/ui";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
import { blizzardCredentials } from "@/server/integrations/blizzard-token";
import { fetchCharacterArmory } from "@/server/integrations/character-armory";
import { fetchCharacterProfile } from "@/server/integrations/character-profile";
import { findGuildMember, loadProfile } from "@/server/profile/repository";

/** Profil d'un membre de la guilde : réservé aux membres, officiers et admins. */
export default async function MemberProfilePage({ params }: PageProps<"/[lang]/membres/[id]">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "member");
  const { id } = await params;
  if (id.length > 64) notFound();
  const database = db();
  const member = await findGuildMember(database, id);
  if (!member) notFound();
  const credentials = blizzardCredentials();
  const profile = await loadProfile(database, member, (main) =>
    fetchCharacterProfile(main, { credentials }),
  );
  // Fiche armurerie : seulement pour un personnage principal relié à Battle.net.
  const linked = Boolean(profile.main?.bnetId);
  const armory =
    linked && profile.main && credentials
      ? await fetchCharacterArmory(profile.main, { credentials, lang })
      : null;

  return (
    <PageShell lang={lang} dict={dict} user={user} path={`/membres/${member.id}`}>
      <div className="space-y-6">
        <Link
          href={`/${lang}/membres`}
          className="inline-block font-mono text-xs uppercase tracking-widest text-accent hover:underline"
        >
          ← {dict.members.back}
        </Link>
        <PageTitle eyebrow={dict.profile.title}>
          {profile.main?.name ?? dict.members.noCharacter}
        </PageTitle>
        <ProfileCard lang={lang} dict={dict} profile={profile} own={member.id === user.id} />
        <ArmorySection
          lang={lang}
          dict={dict}
          characterName={profile.main?.name ?? null}
          armory={armory}
          own={member.id === user.id}
          linked={linked}
          tooltips={<WowheadTooltips />}
        />
      </div>
    </PageShell>
  );
}
