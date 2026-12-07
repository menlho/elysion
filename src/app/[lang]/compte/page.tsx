import Link from "next/link";
import { ArmorySection } from "@/components/armory-section";
import { PageShell } from "@/components/page-shell";
import { ProfileCard } from "@/components/profile-card";
import { WowheadTooltips } from "@/components/wowhead-tooltips";
import { Notice, PageTitle } from "@/components/ui";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
import { fetchCharacterProfile } from "@/server/integrations/character-profile";
import { blizzardCredentials } from "@/server/integrations/blizzard-token";
import { fetchCharacterArmory } from "@/server/integrations/character-armory";
import { loadProfile } from "@/server/profile/repository";

const linkClass =
  "inline-block font-mono text-xs uppercase tracking-widest text-accent hover:underline";

/** Profil du joueur, tel qu'il apparaît aux autres membres. Le paramétrage est dans Paramètres. */
export default async function ProfilePage({ params, searchParams }: PageProps<"/[lang]/compte">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "pending");
  const { bienvenue } = await searchParams;
  const credentials = blizzardCredentials();
  const profile = await loadProfile(db(), user, (main) =>
    fetchCharacterProfile(main, { credentials }),
  );
  // Fiche armurerie : seulement pour un personnage principal relié à Battle.net.
  const linked = Boolean(profile.main?.bnetId);
  const armory =
    linked && profile.main && credentials
      ? await fetchCharacterArmory(profile.main, { credentials, lang })
      : null;
  const p = dict.profile;

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/compte">
      <div className="space-y-6">
        <PageTitle eyebrow={p.title}>{profile.main?.name ?? user.name}</PageTitle>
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
            <Link href={`/${lang}/candidature`} className={linkClass}>
              {dict.account.applyLink}
            </Link>
          </div>
        )}

        <ProfileCard lang={lang} dict={dict} profile={profile} own />
        <ArmorySection
          lang={lang}
          dict={dict}
          characterName={profile.main?.name ?? null}
          armory={armory}
          own
          linked={linked}
          tooltips={<WowheadTooltips />}
        />

        <Link href={`/${lang}/compte/parametres`} className={linkClass}>
          {dict.settings.linkFromProfile}
        </Link>
      </div>
    </PageShell>
  );
}
