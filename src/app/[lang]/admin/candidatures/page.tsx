import { BackToPanel } from "@/components/back-to-panel";
import { PageShell } from "@/components/page-shell";
import { buttonClass, Notice, PageTitle, Panel, subtleButtonClass } from "@/components/ui";
import { formatShortDate } from "@/lib/time";
import { listApplications } from "@/server/applications/repository";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { reviewApplicationAction } from "./actions";

const statusTone = {
  pending: "border-warn text-warn",
  accepted: "border-accent text-accent",
  rejected: "border-line-strong text-muted",
} as const;

export default async function ApplicationsAdminPage({
  params,
  searchParams,
}: PageProps<"/[lang]/admin/candidatures">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "officer");
  const { ok, error } = await searchParams;
  const applications = await listApplications(db());
  const err = errorMessage(dict, error);
  const t = dict.applicationsAdmin;
  const f = dict.application;
  const pending = applications.filter((a) => a.status === "pending");
  const reviewed = applications.filter((a) => a.status !== "pending");

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/admin/candidatures">
      <div className="space-y-6">
        <BackToPanel lang={lang} label={dict.panel.back} />
        <PageTitle eyebrow={dict.nav.admin}>{t.title}</PageTitle>
        <p className="text-sm text-muted">{t.intro}</p>
        {ok && <Notice tone="ok">{t.saved}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}

        <Panel title={`${t.pending} (${pending.length})`}>
          {pending.length === 0 ? (
            <p className="text-sm text-muted">{t.empty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {pending.map((a) => (
                <li key={a.id}>
                  <article aria-labelledby={`app-${a.id}`} className="space-y-4 py-4">
                    <header className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 id={`app-${a.id}`} className="font-display text-lg">
                        {a.characterName}
                      </h3>
                      <p className="font-mono text-xs text-muted">
                        {t.discord} {a.userName} · {formatShortDate(a.createdAt, lang)}
                      </p>
                    </header>
                    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
                      <dt className="text-muted">{f.battletag}</dt>
                      <dd className="select-all font-mono">{a.battletag}</dd>
                      <dt className="text-muted">{f.age}</dt>
                      <dd className="font-mono">{a.age}</dd>
                      <dt className="text-muted">{f.availability}</dt>
                      <dd className="whitespace-pre-line">{a.availability}</dd>
                      <dt className="text-muted">{f.message}</dt>
                      <dd className="whitespace-pre-line break-words">{a.message}</dd>
                    </dl>
                    <div className="flex flex-wrap gap-2">
                      <form action={reviewApplicationAction}>
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="applicationId" value={a.id} />
                        <input type="hidden" name="decision" value="accepted" />
                        <button
                          type="submit"
                          className={buttonClass}
                          aria-label={`${t.accept} : ${a.characterName}`}
                        >
                          {t.accept}
                        </button>
                      </form>
                      <form action={reviewApplicationAction}>
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="applicationId" value={a.id} />
                        <input type="hidden" name="decision" value="rejected" />
                        <button
                          type="submit"
                          className={subtleButtonClass}
                          aria-label={`${t.reject} : ${a.characterName}`}
                        >
                          {t.reject}
                        </button>
                      </form>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {reviewed.length > 0 && (
          <Panel title={t.history}>
            <ul className="divide-y divide-line">
              {reviewed.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <span>
                    {a.characterName}
                    <span className="text-muted"> · {a.userName}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="font-mono text-xs text-muted">
                      {formatShortDate(a.reviewedAt ?? a.createdAt, lang)}
                    </span>
                    <span
                      className={`border px-2 py-0.5 font-mono text-xs uppercase tracking-widest ${statusTone[a.status]}`}
                    >
                      {t.statuses[a.status]}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </PageShell>
  );
}
