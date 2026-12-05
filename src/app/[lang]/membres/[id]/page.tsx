import Link from "next/link";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { ProfileCard } from "@/components/profile-card";
import { PageTitle } from "@/components/ui";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
import { blizzardCredentials } from "@/server/integrations/blizzard-token";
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
      </div>
    </PageShell>
  );
}
