import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { RaidBoard, type BoardLabels, type BoardPlayer } from "@/components/raid-board";
import { Notice, PageTitle, subtleButtonClass } from "@/components/ui";
import { getRaidInstance } from "@/lib/game/raids";
import { formatRaidDate } from "@/lib/time";
import { requirePageRole } from "@/server/auth/session";
import { db } from "@/server/db";
import { resolveLang } from "@/server/i18n-page";
import { getRaidComposition } from "@/server/raids/composition";
import { moveSignupAction } from "./actions";

export default async function RaidCompositionPage({
  params,
}: PageProps<"/[lang]/admin/raids/[id]">) {
  const { lang, dict } = await resolveLang(params);
  const user = await requirePageRole(lang, "officer");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const composition = await getRaidComposition(db(), id);
  if (!composition) notFound();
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
        {event.status === "cancelled" && <Notice tone="info">{dict.calendar.cancelled}</Notice>}
        <RaidBoard
          lang={lang}
          eventId={event.id}
          players={players}
          needs={{ tank: event.needTank, heal: event.needHeal, dps: event.needDps }}
          labels={labels}
          moveAction={moveSignupAction}
        />
      </div>
    </PageShell>
  );
}
