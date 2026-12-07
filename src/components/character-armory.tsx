import type { Locale } from "@/lib/i18n/config";
import { qualityClass } from "@/lib/resources/quality";
import { WOWHEAD_BRANCH, wowheadItemUrl } from "@/lib/resources/schema";
import type {
  RenderBox,
  ArmoryItem,
  ArmoryTree,
  CharacterArmory as Armory,
  EquipmentSlot,
} from "@/server/integrations/character-armory";
import type { TreeLayout } from "@/server/integrations/talent-trees";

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
  talentRank: string;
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
                {tree.layout ? (
                  <TalentGrid tree={tree} layout={tree.layout} lang={lang} labels={labels} />
                ) : (
                  <TalentList tree={tree} lang={lang} />
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function TalentList({ tree, lang }: { tree: ArmoryTree; lang: Locale }) {
  return (
    <ul className="space-y-1 text-sm">
      {tree.talents.map((talent) => (
        <li key={`${talent.spellId ?? talent.name}`} className="flex justify-between gap-2">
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
  );
}

/** Colonnes de la grille d'un arbre (classes statiques pour Tailwind). */
const GRID_COLS = [
  "",
  "grid-cols-1",
  "grid-cols-2",
  "grid-cols-3",
  "grid-cols-4",
  "grid-cols-5",
  "grid-cols-6",
  "grid-cols-7",
  "grid-cols-8",
];
/** Largeur maximale d'un arbre : 3,5 rem par colonne. */
const GRID_WIDTH = [
  "",
  "max-w-14",
  "max-w-28",
  "max-w-42",
  "max-w-56",
  "max-w-70",
  "max-w-84",
  "max-w-98",
  "max-w-112",
];
/** Demi-côté d'une icône dans une case (en cases) : les flèches s'arrêtent au bord. */
const ICON_HALF = 0.36;

/** Flèche d'un talent vers celui qu'il débloque, en coordonnées de cases. */
function arrowPath(from: { row: number; col: number }, to: { row: number; col: number }) {
  const r = (v: number) => Math.round(v * 100) / 100;
  const x1 = from.col + 0.5;
  const y1 = from.row + 0.5;
  const x2 = to.col + 0.5;
  const y2 = to.row + 0.5;
  if (from.row === to.row) {
    const dir = x2 > x1 ? 1 : -1;
    return `M${r(x1 + dir * ICON_HALF)} ${r(y1)}H${r(x2 - dir * ICON_HALF)}`;
  }
  if (from.col === to.col) return `M${r(x1)} ${r(y1 + ICON_HALF)}V${r(y2 - ICON_HALF)}`;
  // Coude : on descend sous le parent jusqu'à la rangée de l'enfant, puis on va de côté.
  const dir = x2 > x1 ? 1 : -1;
  return `M${r(x1)} ${r(y1 + ICON_HALF)}V${r(y2)}H${r(x2 - dir * ICON_HALF)}`;
}

/**
 * Arbre de talents dessiné comme en jeu : une case par position, icône grisée tant que le
 * talent n'est pas appris, rang en bas à droite, flèches vers les talents débloqués.
 * Cases carrées et SVG en unités de cases : les flèches tombent juste à toutes les tailles.
 */
function TalentGrid({
  tree,
  layout,
  lang,
  labels,
}: {
  tree: ArmoryTree;
  layout: TreeLayout;
  lang: Locale;
  labels: ArmoryLabels;
}) {
  const at = new Map(layout.nodes.map((n) => [`${n.row}:${n.col}`, n]));
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const arrows = layout.nodes.flatMap((child) =>
    child.lockedBy
      .map((parentId) => byId.get(parentId))
      .filter((parent) => parent !== undefined)
      .map((parent) => ({
        key: `${parent.id}-${child.id}`,
        d: arrowPath(parent, child),
        lit: parent.rank >= parent.maxRank,
      })),
  );
  const cells = Array.from({ length: layout.rows * layout.cols }, (_, i) => {
    const row = Math.floor(i / layout.cols);
    const col = i % layout.cols;
    return { key: `${row}:${col}`, node: at.get(`${row}:${col}`) };
  });
  return (
    <div className={`relative mx-auto w-full ${GRID_WIDTH[layout.cols]}`} data-talent-tree>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${layout.cols} ${layout.rows}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        fill="none"
      >
        <defs>
          {[false, true].map((lit) => (
            <marker
              key={String(lit)}
              id={`arrow-${tree.specId}-${lit ? "on" : "off"}`}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="0.16"
              markerHeight="0.16"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path d="M0 0L10 5L0 10Z" className={lit ? "fill-accent" : "fill-line-strong"} />
            </marker>
          ))}
        </defs>
        {arrows.map((a) => (
          <path
            key={a.key}
            d={a.d}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            markerEnd={`url(#arrow-${tree.specId}-${a.lit ? "on" : "off"})`}
            className={a.lit ? "stroke-accent" : "stroke-line-strong"}
          />
        ))}
      </svg>
      <ul className={`relative grid ${GRID_COLS[layout.cols]}`}>
        {cells.map(({ key, node }) => (
          <li key={key} className="aspect-square p-[14%]">
            {node && <TalentNodeLink node={node} lang={lang} labels={labels} />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function TalentNodeLink({
  node,
  lang,
  labels,
}: {
  node: TreeLayout["nodes"][number];
  lang: Locale;
  labels: ArmoryLabels;
}) {
  const label = labels.talentRank
    .replace("{name}", node.name)
    .replace("{rank}", String(node.rank))
    .replace("{max}", String(node.maxRank));
  const state =
    node.rank >= node.maxRank
      ? "border-warn"
      : node.rank > 0
        ? "border-accent"
        : "border-line-strong";
  const body = (
    <>
      {node.iconUrl ? (
        // Icône Wowhead ou Blizzard (origines autorisées par la CSP).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={node.iconUrl}
          alt=""
          loading="lazy"
          className={`size-full object-cover ${node.rank === 0 ? "opacity-40 grayscale" : ""}`}
        />
      ) : (
        <span
          aria-hidden="true"
          className={`flex size-full items-center justify-center bg-bg font-mono text-[0.6rem] ${node.rank === 0 ? "text-muted" : "text-fg"}`}
        >
          {node.name
            .split(/[\s'’-]+/)
            .filter((w) => w.length > 2)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase())
            .join("")}
        </span>
      )}
      <span
        aria-hidden="true"
        className={`absolute -right-1.5 -bottom-1.5 border border-line bg-bg px-0.5 font-mono text-[0.6rem] leading-tight ${node.rank >= node.maxRank ? "text-warn" : node.rank > 0 ? "text-accent" : "text-muted"}`}
      >
        {node.rank}/{node.maxRank}
      </span>
    </>
  );
  const className = `relative block size-full border bg-bg ${state}`;
  if (!node.spellId) {
    return (
      <span role="img" aria-label={label} className={className}>
        {body}
      </span>
    );
  }
  return (
    <a
      href={spellUrl(node.spellId, lang)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      data-item-tooltip
      data-wh-rename-link="false"
      className={className}
    >
      {body}
    </a>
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
