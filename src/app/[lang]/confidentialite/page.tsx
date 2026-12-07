import { PageShell } from "@/components/page-shell";
import { PageTitle, Panel } from "@/components/ui";
import { WithEmail } from "@/components/with-email";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
import { getContactEmail } from "@/server/settings/repository";

/** Politique de confidentialité (RGPD) et mentions légales, publiques. */
export default async function PrivacyPage({ params }: PageProps<"/[lang]/confidentialite">) {
  const { lang, dict } = await resolveLang(params);
  const [user, email] = await Promise.all([getCurrentUser(), getContactEmail(db())]);
  const t = dict.legal;
  return (
    <PageShell lang={lang} dict={dict} user={user} path="/confidentialite">
      <div className="mx-auto max-w-3xl space-y-6">
        <PageTitle eyebrow={t.eyebrow}>{t.title}</PageTitle>
        <p className="font-mono text-xs text-muted">{t.updated}</p>
        <p className="text-sm">{t.intro}</p>
        <nav aria-label={t.title} className="flex flex-wrap gap-2 text-xs">
          {t.sections.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              className="border border-line px-2 py-1 text-muted transition-colors duration-200 hover:border-accent hover:text-fg"
            >
              {s.title}
            </a>
          ))}
        </nav>
        {t.sections.map((s) => (
          <Panel key={s.id} id={s.id} title={s.title}>
            <ul className="list-none space-y-3 text-sm text-muted">
              {s.items.map((item) => (
                <li key={item} className="border-l border-line pl-3">
                  <WithEmail text={item} email={email} />
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </div>
    </PageShell>
  );
}
