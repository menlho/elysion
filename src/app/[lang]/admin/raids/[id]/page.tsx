import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { RaidBoard, type BoardLabels, type BoardPlayer } from "@/components/raid-board";
import { RaidGroups } from "@/components/raid-groups";
import { RaidImport } from "@/components/raid-import";
import { Notice, PageTitle, Panel, subtleButtonClass } from "@/components/ui";
import { getRaidInstance } from "@/lib/game/raids";
import { groupLabels, importLabels } from "@/lib/raids/import-labels";
import { formatRaidDate } from "@/lib/time";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { errorMessage, resolveLang } from "@/server/i18n-page";
import { getRaidComposition } from "@/server/raids/composition";
import { getRaidSlots } from "@/server/raids/import";
import { applyRaidImportAction, previewRaidImportAction } from "../import-actions";
import { moveSignupAction } from "./actions";
import { slotViews } from "@/lib/raids/slot-views";

export default async function RaidCompositionPage({
  params,
  searchParams,
}: PageProps<"/[lang]/admin/raids/[id]">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "officer");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const database = db();
  const [composition, slots] = await Promise.all([
    getRaidComposition(database, id),
    getRaidSlots(database, id),
  ]);
  if (!composition) notFound();
  const { imported, error } = await searchParams;
  const err = errorMessage(dict, error);
  const { event } = composition;
  const instance = getRaidInstance(event.instanceSlug);
  const t = dict.composition;

  const players: BoardPlayer[] = composition.players.map((p) => ({
    userId: p.userId,
    userName: p.userName,
    status: p.status ?? "none",
    character: p.character,
    characters: p.characters,
    comment: p.comment,
  }));
  const labels: BoardLabels = {
    columns: {
      present: dict.statuses.present,
      bench: dict.statuses.bench,
      absent: dict.statuses.absent,
      none: dict.statuses.none,
    },
    combatRoles: dict.combatRoles,
    moveTo: t.moveTo,
    remove: t.remove,
    character: dict.calendar.character,
    search: t.search,
    empty: t.empty,
    noCharacter: dict.errors.no_character,
    moved: t.moved,
    needs: dict.calendar.needs,
    dragHint: t.dragHint,
    errors: dict.errors,
  };

  return (
    <PageShell lang={lang} dict={dict} user={user} path={`/admin/raids/${id}`}>
      <div className="space-y-6">
        <PageTitle eyebrow={t.title}>{instance?.name ?? event.instanceSlug}</PageTitle>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-sm text-muted first-letter:uppercase">
            {formatRaidDate(event.startsAt, lang)} · {instance?.size} {dict.calendar.players}
          </p>
          <Link href={`/${lang}/admin/raids`} className={subtleButtonClass}>
            {t.back}
          </Link>
        </div>
        {imported && <Notice tone="ok">{dict.raidImport.imported}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}
        {event.status === "cancelled" && <Notice tone="info">{dict.calendar.cancelled}</Notice>}
        <RaidBoard
          lang={lang}
          eventId={event.id}
          players={players}
          needs={{ tank: event.needTank, heal: event.needHeal, dps: event.needDps }}
          labels={labels}
          moveAction={moveSignupAction}
        />
        {slots.length > 0 && (
          <section aria-labelledby="raid-groups" className="space-y-3">
            <h2 id="raid-groups" className="font-display text-xs uppercase tracking-[0.25em]">
              {dict.raidGroups.title}
            </h2>
            <RaidGroups
              size={instance?.size ?? 40}
              slots={slotViews(slots, lang, dict.raidGroups.noAccount)}
              lang={lang}
              labels={groupLabels(dict)}
            />
          </section>
        )}
        <Panel title={dict.raidImport.title}>
          <RaidImport
            lang={lang}
            eventId={event.id}
            from="composition"
            labels={importLabels(dict, true)}
            previewAction={previewRaidImportAction}
            applyAction={applyRaidImportAction}
          />
        </Panel>
      </div>
    </PageShell>
  );
}
