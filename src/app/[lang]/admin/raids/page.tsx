import Link from "next/link";
import { BackToPanel } from "@/components/back-to-panel";
import { PageShell } from "@/components/page-shell";
import {
  buttonClass,
  inputClass,
  Notice,
  PageTitle,
  Panel,
  subtleButtonClass,
} from "@/components/ui";
import { getRaidInstance, RAID_INSTANCES } from "@/lib/game/raids";
import { formatRaidDate, toGuildDateTimeInput } from "@/lib/time";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { listUpcomingRaids } from "@/server/raids/repository";
import { summarize } from "@/server/raids/rules";
import { saveRaidAction, toggleRaidCancelledAction } from "./actions";

const label = "block text-xs uppercase tracking-widest text-muted";

export default async function RaidsAdminPage({
  params,
  searchParams,
}: PageProps<"/[lang]/admin/raids">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "officer");
  const { ok, error, edit } = await searchParams;
  const raids = await listUpcomingRaids(db(), { includeCancelled: true });
  const editing = typeof edit === "string" ? raids.find((r) => r.id === edit) : undefined;
  const err = errorMessage(dict, error);
  const t = dict.raidsAdmin;

  return (
    <PageShell lang={lang} dict={dict} user={user} path="/admin/raids">
      <div className="space-y-6">
        <BackToPanel lang={lang} label={dict.panel.back} />
        <PageTitle eyebrow={dict.nav.admin}>{t.title}</PageTitle>
        {ok && <Notice tone="ok">{t.saved}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}

        <div className="grid gap-6 lg:grid-cols-[1fr_2fr]">
          <Panel title={editing ? t.edit : t.create}>
            <form action={saveRaidAction} className="space-y-4" key={editing?.id ?? "new"}>
              <input type="hidden" name="lang" value={lang} />
              {editing && <input type="hidden" name="id" value={editing.id} />}
              <label className={label}>
                {t.instance}
                <select
                  name="instanceSlug"
                  required
                  defaultValue={editing?.instanceSlug}
                  className={`${inputClass} mt-1`}
                >
                  {RAID_INSTANCES.map((r) => (
                    <option key={r.slug} value={r.slug}>
                      {r.name} ({r.size})
                    </option>
                  ))}
                </select>
              </label>
              <label className={label}>
                {t.startsAt}
                <input
                  type="datetime-local"
                  name="startsAt"
                  required
                  defaultValue={editing ? toGuildDateTimeInput(editing.startsAt) : undefined}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["needTank", "needHeal", "needDps"] as const).map((field) => (
                  <label key={field} className={label}>
                    {t[field]}
                    <input
                      type="number"
                      name={field}
                      min={0}
                      max={40}
                      required
                      defaultValue={editing ? editing[field] : 0}
                      className={`${inputClass} mt-1`}
                    />
                  </label>
                ))}
              </div>
              <label className={label}>
                {t.notes}
                <textarea
                  name="notes"
                  maxLength={500}
                  rows={3}
                  defaultValue={editing?.notes ?? ""}
                  className={`${inputClass} mt-1`}
                />
              </label>
              <div className="flex gap-2">
                <button type="submit" className={buttonClass}>
                  {editing ? t.submitEdit : t.submitCreate}
                </button>
                {editing && (
                  <Link href={`/${lang}/admin/raids`} className={subtleButtonClass}>
                    {t.create}
                  </Link>
                )}
              </div>
            </form>
          </Panel>

          <Panel title={t.list}>
            {raids.length === 0 ? (
              <p className="text-sm text-muted">{dict.calendar.empty}</p>
            ) : (
              <ul className="divide-y divide-line">
                {raids.map((raid) => {
                  const instance = getRaidInstance(raid.instanceSlug);
                  const summary = summarize(raid.roster);
                  const cancelled = raid.status === "cancelled";
                  return (
                    <li
                      key={raid.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div
                        className={
                          cancelled ? "text-muted line-through decoration-warn" : undefined
                        }
                      >
                        <p className="font-display text-sm uppercase tracking-[0.2em]">
                          {instance?.name}
                          {cancelled && (
                            <span className="ml-2 font-mono text-xs text-warn">
                              {dict.calendar.cancelled}
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-xs text-muted first-letter:uppercase">
                          {formatRaidDate(raid.startsAt, lang)} · {summary.present}/{instance?.size}{" "}
                          {dict.statuses.present.toLowerCase()}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Link
                          href={`/${lang}/admin/raids/${raid.id}`}
                          className={subtleButtonClass}
                          aria-label={`${dict.composition.open} : ${instance?.name}, ${formatRaidDate(raid.startsAt, lang)}`}
                        >
                          {dict.composition.open}
                        </Link>
                        <Link
                          href={`/${lang}/admin/raids?edit=${raid.id}`}
                          className={subtleButtonClass}
                        >
                          {t.editLink}
                        </Link>
                        <form action={toggleRaidCancelledAction}>
                          <input type="hidden" name="lang" value={lang} />
                          <input type="hidden" name="id" value={raid.id} />
                          <input type="hidden" name="cancelled" value={String(!cancelled)} />
                          <button type="submit" className={subtleButtonClass}>
                            {cancelled ? t.restore : t.cancel}
                          </button>
                        </form>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </PageShell>
  );
}
