import type { GroupSlotView } from "@/components/raid-groups";
import type { Locale } from "@/lib/i18n/config";

type StoredSlot = {
  position: number;
  classSlug: string;
  role: GroupSlotView["role"];
  playerName: string | null;
  userId: string | null;
};

/**
 * Cases enregistrées → vue en groupes : un joueur reconnu renvoie vers son profil,
 * un joueur sans compte sur le site est signalé comme tel.
 */
export function slotViews(
  slots: readonly StoredSlot[],
  lang: Locale,
  noAccount: string,
): GroupSlotView[] {
  return slots.map((s) => ({
    position: s.position,
    classSlug: s.classSlug,
    role: s.role,
    name: s.playerName,
    href: s.userId ? `/${lang}/membres/${s.userId}` : null,
    hint: s.playerName !== null && !s.userId ? noAccount : null,
    hintTone: "muted",
  }));
}
