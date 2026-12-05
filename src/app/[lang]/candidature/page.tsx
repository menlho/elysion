import type { ReactNode } from "react";
import Link from "next/link";
import { DiscordSignInButton } from "@/components/auth-buttons";
import { PageShell } from "@/components/page-shell";
import { buttonClass, inputClass, Notice, PageTitle, Panel } from "@/components/ui";
import { serverEnv } from "@/env";
import { APPLICATION_LIMITS } from "@/lib/applications/schema";
import { hasRole } from "@/lib/auth/roles";
import { formatShortDate } from "@/lib/time";
import { getLatestApplication } from "@/server/applications/repository";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { submitApplicationAction } from "./actions";

const label = "block text-xs uppercase tracking-widest text-muted";
const hint = "mt-1 text-xs text-muted";

export default async function ApplicationPage({
  params,
  searchParams,
}: PageProps<"/[lang]/candidature">) {
  const { lang, dict } = await resolveLang(params);
  const user = await getCurrentUser();
  const { ok, error } = await searchParams;
  const err = errorMessage(dict, error);
  const t = dict.application;
  const latest = user?.role === "pending" ? await getLatestApplication(db(), user.id) : null;
  const env = serverEnv();
  const discordReady = Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET);

  let body: ReactNode;
  if (!user) {
    body = (
      <Panel>
        <p className="mb-6 text-sm text-muted">{t.signInFirst}</p>
        {discordReady ? (
          <DiscordSignInButton
            label={dict.auth.discord}
            callbackURL={`/${lang}/compte?bienvenue=1`}
          />
        ) : (
          <Notice tone="info">{dict.auth.unavailable}</Notice>
        )}
      </Panel>
    );
  } else if (hasRole(user.role, "member")) {
    body = <Notice tone="info">{t.alreadyMember}</Notice>;
  } else if (latest?.status === "pending") {
    body = (
      <Panel title={t.sentTitle}>
        <p className="text-sm text-muted">
          {t.sentOn.replace("{date}", formatShortDate(latest.createdAt, lang))}
        </p>
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted">{t.characterName}</dt>
          <dd>{latest.characterName}</dd>
          <dt className="text-muted">{t.battletag}</dt>
          <dd className="font-mono">{latest.battletag}</dd>
          <dt className="text-muted">{t.age}</dt>
          <dd className="font-mono">{latest.age}</dd>
          <dt className="text-muted">{t.availability}</dt>
          <dd className="whitespace-pre-line">{latest.availability}</dd>
          <dt className="text-muted">{t.message}</dt>
          <dd className="whitespace-pre-line">{latest.message}</dd>
        </dl>
      </Panel>
    );
  } else {
    body = (
      <>
        {latest?.status === "rejected" && <Notice tone="info">{t.rejected}</Notice>}
        <Panel>
          <form action={submitApplicationAction} className="space-y-4">
            <input type="hidden" name="lang" value={lang} />
            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className={`${label} mb-1`}>{t.characterName}</legend>
              <label className={label}>
                {t.firstName}
                <input
                  name="firstName"
                  required
                  minLength={2}
                  maxLength={12}
                  autoComplete="off"
                  className={`${inputClass} mt-1`}
                />
              </label>
              <label className={label}>
                {t.lastName}
                <input
                  name="lastName"
                  minLength={2}
                  maxLength={12}
                  autoComplete="off"
                  aria-describedby="lastname-hint"
                  className={`${inputClass} mt-1`}
                />
                <span
                  id="lastname-hint"
                  className="mt-1 block text-xs normal-case tracking-normal text-muted"
                >
                  {t.nameHint}
                </span>
              </label>
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>
                {t.battletag}
                <input
                  name="battletag"
                  required
                  maxLength={20}
                  placeholder={t.battletagPlaceholder}
                  autoComplete="off"
                  className={`${inputClass} mt-1 font-mono`}
                />
              </label>
              <label className={label}>
                {t.age}
                <input
                  type="number"
                  name="age"
                  required
                  min={APPLICATION_LIMITS.ageMin}
                  max={APPLICATION_LIMITS.ageMax}
                  inputMode="numeric"
                  className={`${inputClass} mt-1 font-mono`}
                />
              </label>
            </div>
            <div>
              <label htmlFor="availability" className={label}>
                {t.availability}
              </label>
              <p id="availability-hint" className={hint}>
                {t.availabilityHint}
              </p>
              <textarea
                id="availability"
                name="availability"
                aria-describedby="availability-hint"
                required
                rows={3}
                maxLength={APPLICATION_LIMITS.availabilityMax}
                className={`${inputClass} mt-1`}
              />
            </div>
            <div>
              <label htmlFor="message" className={label}>
                {t.message}
              </label>
              <p id="message-hint" className={hint}>
                {t.messageHint}
              </p>
              <textarea
                id="message"
                name="message"
                aria-describedby="message-hint"
                required
                rows={6}
                maxLength={APPLICATION_LIMITS.messageMax}
                className={`${inputClass} mt-1`}
              />
            </div>
            <button type="submit" className={buttonClass}>
              {t.submit}
            </button>
          </form>
        </Panel>
      </>
    );
  }

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/candidature">
      <div className="mx-auto max-w-3xl space-y-6">
        <PageTitle eyebrow={dict.nav.recruitment}>{t.title}</PageTitle>
        <p className="text-sm text-muted">{t.intro}</p>
        {ok && <Notice tone="ok">{t.saved}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}
        {body}
        {user && (
          <p className="text-sm text-muted">
            <Link href={`/${lang}/compte`} className="text-accent hover:underline">
              {t.accountLink}
            </Link>
          </p>
        )}
      </div>
    </PageShell>
  );
}
