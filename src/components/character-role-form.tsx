import { inputClass, subtleButtonClass } from "@/components/ui";
import { hasRoleChoice, rolesFor, type CombatRole } from "@/lib/game/classes";
import type { Locale } from "@/lib/i18n/config";

type Props = {
  action: (formData: FormData) => Promise<void>;
  lang: Locale;
  characterId: string;
  characterName: string;
  classSlug: string;
  role: CombatRole;
  labels: {
    /** Libellé accessible du sélecteur, ex. « Rôle de combat ». */
    role: string;
    apply: string;
    roles: Record<CombatRole, string>;
  };
};

/**
 * Rôle de combat d'un personnage : un sélecteur limité aux rôles de sa classe,
 * ou le rôle seul quand la classe n'en a qu'un (un mage reste DPS).
 */
export function CharacterRoleForm({
  action,
  lang,
  characterId,
  characterName,
  classSlug,
  role,
  labels,
}: Props) {
  if (!hasRoleChoice(classSlug)) {
    return (
      <span className="font-mono text-xs uppercase tracking-widest text-muted">
        {labels.roles[role]}
      </span>
    );
  }
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="characterId" value={characterId} />
      <select
        name="role"
        defaultValue={role}
        aria-label={`${labels.role} ${characterName}`}
        className={inputClass}
      >
        {rolesFor(classSlug).map((r) => (
          <option key={r} value={r}>
            {labels.roles[r]}
          </option>
        ))}
      </select>
      <button
        type="submit"
        className={subtleButtonClass}
        aria-label={`${labels.apply} : ${labels.role} ${characterName}`}
      >
        {labels.apply}
      </button>
    </form>
  );
}
