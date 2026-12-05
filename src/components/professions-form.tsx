import { subtleButtonClass, inputClass } from "@/components/ui";
import {
  MAX_SKILL,
  PROFESSIONS,
  type ProfessionEntry,
  type ProfessionKind,
} from "@/lib/game/professions";
import type { Locale } from "@/lib/i18n/config";

type Labels = {
  edit: string;
  primary: string;
  secondary: string;
  skill: string;
  hint: string;
  save: string;
};

/** Saisie manuelle des métiers, quand Battle.net ne les fournit pas. */
export function ProfessionsForm({
  action,
  lang,
  current,
  labels,
}: {
  action: (formData: FormData) => Promise<void>;
  lang: Locale;
  current: readonly ProfessionEntry[];
  labels: Labels;
}) {
  const known = new Map(current.map((p) => [p.slug, p.skill]));
  const group = (kind: ProfessionKind, legend: string) => (
    <fieldset className="space-y-1">
      <legend className="mb-1 font-mono text-xs uppercase tracking-widest text-muted">
        {legend}
      </legend>
      {PROFESSIONS.filter((p) => p.kind === kind).map((p) => {
        const id = `profession-${p.slug}`;
        const skill = known.get(p.slug);
        return (
          <div key={p.slug} className="flex items-center justify-between gap-2 text-sm">
            <label htmlFor={id} className="flex items-center gap-2">
              <input
                id={id}
                type="checkbox"
                name="profession"
                value={p.slug}
                defaultChecked={known.has(p.slug)}
                className="size-4 accent-[#5bd6a8]"
              />
              {p.name[lang]}
            </label>
            <input
              type="number"
              name={`skill-${p.slug}`}
              min={1}
              max={MAX_SKILL}
              inputMode="numeric"
              defaultValue={skill ?? ""}
              aria-label={`${labels.skill} : ${p.name[lang]}`}
              placeholder="—"
              className={`${inputClass} w-20 py-1 text-right`}
            />
          </div>
        );
      })}
    </fieldset>
  );

  return (
    <details className="group border-t border-line pt-3">
      <summary className="cursor-pointer font-mono text-xs uppercase tracking-widest text-accent hover:underline">
        {labels.edit}
      </summary>
      <form action={action} className="mt-3 space-y-4">
        <input type="hidden" name="lang" value={lang} />
        <p className="text-xs text-muted">{labels.hint}</p>
        {group("primary", labels.primary)}
        {group("secondary", labels.secondary)}
        <button type="submit" className={subtleButtonClass}>
          {labels.save}
        </button>
      </form>
    </details>
  );
}
