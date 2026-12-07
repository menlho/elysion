import type { Locale } from "@/lib/i18n/config";
import { qualityClass } from "@/lib/resources/quality";
import { WOWHEAD_BRANCH, wowheadItemUrl } from "@/lib/resources/schema";
import type {
  RenderBox,
  ArmoryItem,
  CharacterArmory as Armory,
  EquipmentSlot,
} from "@/server/integrations/character-armory";

export type ArmoryLabels = {
  title: string;
  source: string;
  equipment: string;
  talents: string;
  renderAlt: string;
  noRender: string;
  empty: string;
  itemLevel: string;
  points: string;
  noEquipment: string;
  noTalents: string;
  slots: Record<EquipmentSlot, string>;
};

/** Colonnes de l'armurerie : à gauche et à droite du personnage, armes en dessous. */
const LEFT: EquipmentSlot[] = [
  "HEAD",
  "NECK",
  "SHOULDER",
  "BACK",
  "CHEST",
  "SHIRT",
  "TABARD",
  "WRIST",
];
const RIGHT: EquipmentSlot[] = [
  "HANDS",
  "WAIST",
  "LEGS",
  "FEET",
  "FINGER_1",
  "FINGER_2",
  "TRINKET_1",
  "TRINKET_2",
];
const WEAPONS: EquipmentSlot[] = ["MAIN_HAND", "OFF_HAND", "RANGED"];
/** Colonnes des arbres de talents, selon leur nombre (classes statiques pour Tailwind). */
const TREE_COLUMNS = ["", "", "sm:grid-cols-2", "sm:grid-cols-3", "sm:grid-cols-2 lg:grid-cols-4"];

function spellUrl(spellId: number, lang: Locale) {
  return `https://www.wowhead.com/${WOWHEAD_BRANCH}/${lang === "fr" ? "fr/" : ""}spell=${spellId}`;
}

function SlotIcon({ item }: { item: ArmoryItem | undefined }) {
  if (!item?.iconUrl) {
    return <span aria-hidden="true" className="size-10 shrink-0 border border-line bg-bg" />;
  }
  return (
    // Icône du serveur d'images de Blizzard (origine autorisée par la CSP).
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={item.iconUrl}
      alt=""
      width={40}
      height={40}
      loading="lazy"
      className={`size-10 shrink-0 border ${item.quality >= 2 ? "border-line-strong" : "border-line"}`}
    />
  );
}

function Slot({
  slot,
  item,
  lang,
  labels,
  mirrored,
}: {
  slot: EquipmentSlot;
  item: ArmoryItem | undefined;
  lang: Locale;
  labels: ArmoryLabels;
  /** Colonne de droite sur grand écran : icône à droite, texte aligné à droite. */
  mirrored?: boolean;
}) {
  return (
    <li
      data-item-area={item ? "" : undefined}
      className={`flex min-h-16 items-center gap-3 bg-surface px-3 py-2 ${mirrored ? "lg:flex-row-reverse lg:text-right" : ""}`}
    >
      <SlotIcon item={item} />
      <div className="min-w-0 flex-1">
        <p className="font-mono text-xs uppercase tracking-widest text-muted">
          {labels.slots[slot]}
          {item?.itemLevel ? ` · ${labels.itemLevel.replace("{n}", String(item.itemLevel))}` : ""}
        </p>
        {item ? (
          <>
            <a
              href={wowheadItemUrl(item.itemId, lang)}
              target="_blank"
              rel="noopener noreferrer"
              data-item-tooltip
              data-wowhead={item.enchantId ? `ench=${item.enchantId}` : undefined}
              className={`block truncate text-sm hover:underline ${qualityClass(item.quality)}`}
            >
              {item.name}
            </a>
            {item.enchant && <p className="truncate text-xs text-accent">{item.enchant}</p>}
          </>
        ) : (
          <p className="text-sm text-muted">{labels.empty}</p>
        )}
      </div>
    </li>
  );
}

/**
 * Fiche personnage façon armurerie : rendu en pied au centre, équipement autour, talents
 * en dessous. Données lues sur Battle.net (voir `fetchCharacterArmory`).
 */
export function CharacterArmory({
  armory,
  characterName,
  lang,
  labels,
}: {
  armory: Armory;
  characterName: string;
  lang: Locale;
  labels: ArmoryLabels;
}) {
  const bySlot = new Map((armory.equipment ?? []).map((i) => [i.slot, i]));
  const column = (slots: EquipmentSlot[], mirrored = false) => (
    <ul className="grid gap-px bg-line">
      {slots.map((slot) => (
        <Slot
          key={slot}
          slot={slot}
          item={bySlot.get(slot)}
          lang={lang}
          labels={labels}
          mirrored={mirrored}
        />
      ))}
    </ul>
  );

  return (
    <section aria-labelledby="armory-title" className="border border-line bg-surface">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-4 sm:px-6">
        <h2 id="armory-title" className="font-display text-sm uppercase tracking-[0.25em]">
          {labels.title}
        </h2>
        <p className="font-mono text-xs text-muted">{labels.source}</p>
      </header>

      <div aria-label={labels.equipment} role="group">
        {armory.equipment === null && (
          <p className="border-b border-line px-4 py-3 text-sm text-muted sm:px-6">
            {labels.noEquipment}
          </p>
        )}
        <div className="grid gap-px bg-line lg:grid-cols-[1fr_minmax(16rem,22rem)_1fr]">
          <div className="order-2 bg-surface lg:order-1">{column(LEFT)}</div>
          <div className="relative order-1 h-[28rem] overflow-hidden bg-bg [container-type:size] lg:order-2 lg:h-auto lg:min-h-[32rem]">
            <ArmoryBackdrop />
            {armory.renderUrl && armory.renderBox ? (
              <FittedRender
                url={armory.renderUrl}
                box={armory.renderBox}
                alt={labels.renderAlt.replace("{name}", characterName)}
              />
            ) : armory.renderUrl ? (
              // Silhouette non mesurée : cadrage par défaut d'après la hauteur du cadre (cqh).
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={armory.renderUrl}
                alt={labels.renderAlt.replace("{name}", characterName)}
                loading="lazy"
                data-armory-render
                className="absolute bottom-[-30cqh] left-1/2 h-auto w-[300cqh] max-w-none -translate-x-1/2"
              />
            ) : (
              <p className="relative flex h-full items-center justify-center px-6 text-center text-sm text-muted">
                {labels.noRender}
              </p>
            )}
          </div>
          <div className="order-3 bg-surface">{column(RIGHT, true)}</div>
        </div>
        <div className="border-t border-line">
          <ul className="grid gap-px bg-line sm:grid-cols-3">
            {WEAPONS.map((slot) => (
              <Slot key={slot} slot={slot} item={bySlot.get(slot)} lang={lang} labels={labels} />
            ))}
          </ul>
        </div>
      </div>

      <div className="border-t border-line px-4 py-4 sm:px-6">
        <h3 className="mb-3 font-display text-xs uppercase tracking-[0.25em]">{labels.talents}</h3>
        {armory.talents === null ? (
          <p className="text-sm text-muted">{labels.noTalents}</p>
        ) : (
          <div
            className={`grid gap-px border border-line bg-line ${TREE_COLUMNS[armory.talents.length] ?? ""}`}
          >
            {armory.talents.map((tree) => (
              <section key={tree.name} aria-label={tree.name} className="bg-surface p-3">
                <h4 className="mb-2 flex justify-between gap-2 font-mono text-xs uppercase tracking-widest">
                  <span>{tree.name}</span>
                  <span className="text-accent">
                    {labels.points.replace("{n}", String(tree.points))}
                  </span>
                </h4>
                <ul className="space-y-1 text-sm">
                  {tree.talents.map((talent) => (
                    <li
                      key={`${talent.spellId ?? talent.name}`}
                      className="flex justify-between gap-2"
                    >
                      {talent.spellId ? (
                        <a
                          href={spellUrl(talent.spellId, lang)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate hover:underline"
                        >
                          {talent.name}
                        </a>
                      ) : (
                        <span className="truncate">{talent.name}</span>
                      )}
                      <span className="font-mono text-xs text-muted">{talent.rank}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Rendu cadré sur la silhouette mesurée : la vue SVG ne montre que la zone opaque (plus une
 * marge), mise à l'échelle pour tenir dans le cadre, pieds posés sur le socle. Un nain et un
 * gnome occupent ainsi la même hauteur. Attributs SVG seulement : rien en style en ligne.
 */
function FittedRender({ url, box, alt }: { url: string; box: RenderBox; alt: string }) {
  const padX = Math.round(box.w * 0.06);
  const padTop = Math.round(box.h * 0.04);
  const padBottom = Math.round(box.h * 0.01);
  const viewBox = [box.x - padX, box.y - padTop, box.w + 2 * padX, box.h + padTop + padBottom].join(
    " ",
  );
  return (
    <svg
      role="img"
      aria-label={alt}
      viewBox={viewBox}
      preserveAspectRatio="xMidYMax meet"
      data-armory-render
      className="absolute inset-x-4 top-[4%] bottom-[9%] h-[87%] w-[calc(100%-2rem)]"
    >
      <image href={url} width={box.width} height={box.height} />
    </svg>
  );
}

/**
 * Décor derrière le personnage : cercle runique et socle en traits d'1 px, aux couleurs du
 * thème (pas de dégradé, pas de style en ligne).
 */
function ArmoryBackdrop() {
  const ticks = Array.from({ length: 24 }, (_, i) => (i * 360) / 24);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 600"
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-0 h-full w-full text-line-strong [&_*]:[vector-effect:non-scaling-stroke]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
    >
      <g className="text-line">
        {[80, 160, 240, 320].map((x) => (
          <line key={`v${x}`} x1={x} y1="0" x2={x} y2="600" stroke="currentColor" />
        ))}
        {[100, 200, 300, 400].map((y) => (
          <line key={`h${y}`} x1="0" y1={y} x2="400" y2={y} stroke="currentColor" />
        ))}
      </g>
      <g transform="translate(200 300)">
        <circle r="170" />
        <circle r="150" className="text-line" stroke="currentColor" />
        <circle r="110" strokeDasharray="2 6" />
        {ticks.map((a) => (
          <line
            key={a}
            x1="0"
            y1="-170"
            x2="0"
            y2={a % 45 === 0 ? "-150" : "-162"}
            transform={`rotate(${a})`}
          />
        ))}
        <path d="M0 -150 L130 75 L-130 75 Z" className="text-line" stroke="currentColor" />
        <path d="M0 150 L130 -75 L-130 -75 Z" className="text-line" stroke="currentColor" />
      </g>
      <g transform="translate(200 540)" className="text-accent/40" stroke="currentColor">
        <ellipse rx="120" ry="18" />
        <ellipse rx="80" ry="11" className="text-accent/25" stroke="currentColor" />
      </g>
    </svg>
  );
}
