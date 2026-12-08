import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { raidPath } from "@/lib/raids/links";
import { requirePageRole } from "@/server/auth/session";
import { resolveLang } from "@/server/i18n-page";

/**
 * Ancienne page de composition : tout s'organise maintenant sur la page du raid, en mode
 * Modifier (groupes, rôles, bench, absents, import). Les anciens liens y mènent.
 */
export default async function RaidCompositionPage({
  params,
}: PageProps<"/[lang]/admin/raids/[id]">) {
  const { lang } = await resolveLang(params);
  await requirePageRole(lang, "officer");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  redirect(`${raidPath(lang, id)}?edit=1`);
}
