import { redirect } from "next/navigation";
import { DiscordSignInButton } from "@/components/auth-buttons";
import { PageShell } from "@/components/page-shell";
import { Notice, PageTitle, Panel } from "@/components/ui";
import { serverEnv } from "@/env";
import { getCurrentUser } from "@/server/auth/session";
import { resolveLang } from "@/server/i18n-page";

export default async function LoginPage({ params, searchParams }: PageProps<"/[lang]/connexion">) {
  const { lang, dict } = await resolveLang(params);
  const user = await getCurrentUser();
  if (user) redirect(`/${lang}/compte`);
  const { error } = await searchParams;
  const env = serverEnv();
  const discordReady = Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET);

  return (
    <PageShell lang={lang} dict={dict} user={null} path="/connexion">
      <div className="mx-auto max-w-lg space-y-6">
        <PageTitle eyebrow="Discord">{dict.auth.title}</PageTitle>
        {error && <Notice tone="error">{dict.auth.error}</Notice>}
        <Panel>
          <p className="mb-6 text-sm text-muted">{dict.auth.intro}</p>
          {discordReady ? (
            <DiscordSignInButton
              label={dict.auth.discord}
              callbackURL={`/${lang}/compte?bienvenue=1`}
            />
          ) : (
            <Notice tone="info">{dict.auth.unavailable}</Notice>
          )}
        </Panel>
      </div>
    </PageShell>
  );
}
