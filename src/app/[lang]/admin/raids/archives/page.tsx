import Link from "next/link";
import { PageShell } from "@/components/page-shell";
import { Notice, PageTitle, Panel } from "@/components/ui";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { listArchivedRaids } from "@/server/raids/repository";
import { EndedRaidList } from "../ended-raids";

/** Archives des raids : seul endroit où les raids archivés restent visibles. */
export default async function RaidArchivesPage({
  params,
  searchParams,
}: PageProps<"/[lang]/admin/raids/archives">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "officer");
  const { ok, error } = await searchParams;
  const raids = await listArchivedRaids(db());
  const err = errorMessage(dict, error);
  const t = dict.raidsAdmin;

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/admin/raids/archives">
      <div className="space-y-6">
        <Link
          href={`/${lang}/admin/raids`}
          className="inline-block font-mono text-xs uppercase tracking-widest text-accent hover:underline"
        >
          ← {t.backToPlanner}
        </Link>
        <PageTitle eyebrow={t.title}>{t.archives}</PageTitle>
        {ok && <Notice tone="ok">{t.saved}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}
        <Panel>
          <p className="mb-2 text-sm text-muted">{t.archivesIntro}</p>
          <EndedRaidList
            raids={raids}
            lang={lang}
            dict={dict}
            from="archives"
            empty={t.archivesEmpty}
          />
        </Panel>
      </div>
    </PageShell>
  );
}
