import Link from "next/link";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { CharacterArmory as Armory } from "@/server/integrations/character-armory";
import { CharacterArmory } from "./character-armory";
import { ItemTooltips } from "./item-tooltips";
import { Notice } from "./ui";

/**
 * Fiche personnage sous le bloc profil. Réservée aux joueurs dont le personnage principal
 * vient de Battle.net : sans lien, seul le propriétaire voit une invitation à le faire.
 */
export function ArmorySection({
  lang,
  dict,
  characterName,
  armory,
  own,
  linked,
  tooltips,
}: {
  lang: Locale;
  dict: Dictionary;
  characterName: string | null;
  /** null : pas de lecture (personnage non lié, ou Battle.net non configuré). */
  armory: Armory | null;
  own: boolean;
  /** Personnage principal relié à Battle.net. */
  linked: boolean;
  /** Script des infobulles Wowhead (composant serveur, avec le nonce CSP). */
  tooltips?: React.ReactNode;
}) {
  const t = dict.armory;
  if (!linked) {
    if (!own) return null;
    return (
      <Notice tone="info">
        {t.linkHint}{" "}
        <Link href={`/${lang}/compte/parametres`} className="underline underline-offset-4">
          {t.linkCta}
        </Link>
      </Notice>
    );
  }
  if (!armory || !characterName) return null;
  if (armory.equipment === null && armory.renderUrl === null && armory.talents === null) {
    return <Notice tone="info">{t.unavailable}</Notice>;
  }
  return (
    <>
      <CharacterArmory armory={armory} characterName={characterName} lang={lang} labels={t} />
      {armory.equipment && (
        <>
          {tooltips}
          <ItemTooltips />
        </>
      )}
    </>
  );
}
