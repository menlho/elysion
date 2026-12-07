import { redirect } from "next/navigation";
import { DiscordSignInButton } from "@/components/auth-buttons";
import { PageShell } from "@/components/page-shell";
import { Notice, PageTitle, Panel } from "@/components/ui";
import { serverEnv } from "@/env";
import { safeReturnPath } from "@/lib/raids/links";
import { getCurrentUser } from "@/server/auth/session";
import { resolveLang } from "@/server/i18n-page";

export default async function LoginPage({ params, searchParams }: PageProps<"/[lang]/connexion">) {
  const { lang, dict } = await resolveLang(params);
  const { error, suite, compte } = await searchParams;
  // Retour après connexion (ex. un raid ouvert depuis un lien) : chemin interne vérifié.
  const returnTo = safeReturnPath(suite);
  const user = await getCurrentUser();
  if (user) redirect(returnTo ?? `/${lang}/compte`);
  const env = serverEnv();
  const discordReady = Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET);

  return (
    <PageShell lang={lang} dict={dict} user={null} path="/connexion">
      <div className="mx-auto max-w-lg space-y-6">
        <PageTitle eyebrow="Discord">{dict.auth.title}</PageTitle>
        {compte === "supprime" && <Notice tone="ok">{dict.dataControls.deleted}</Notice>}
        {error && <Notice tone="error">{dict.auth.error}</Notice>}
        {returnTo && <Notice tone="info">{dict.auth.raidInvite}</Notice>}
        <Panel>
          <p className="mb-6 text-sm text-muted">{dict.auth.intro}</p>
          {discordReady ? (
            <DiscordSignInButton
              label={dict.auth.discord}
              callbackURL={returnTo ?? `/${lang}/compte?bienvenue=1`}
            />
          ) : (
            <Notice tone="info">{dict.auth.unavailable}</Notice>
          )}
        </Panel>
      </div>
    </PageShell>
  );
}
