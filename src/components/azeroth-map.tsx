import type { RaidInstance } from "@/lib/game/raids";

/**
 * Carte d'Azeroth stylisée, entièrement vectorielle et dessinée pour Elysion
 * (aucun asset Blizzard). Les continents sont tracés en courbes de niveau,
 * à la manière d'un relevé topographique.
 */
const KALIMDOR =
  "M230 40C300 20 360 50 370 110C380 170 330 200 345 250C360 300 410 330 390 400C370 470 300 520 240 510C180 500 200 440 170 400C140 360 120 300 140 240C160 180 150 120 180 80C195 60 210 48 230 40Z";
const EASTERN_KINGDOMS =
  "M700 60C760 40 820 70 810 130C800 180 760 200 775 250C790 300 850 320 840 380C830 440 770 500 720 490C680 480 700 430 680 400C655 360 640 320 660 270C680 220 640 180 650 130C660 90 670 70 700 60Z";
const NORTHREND =
  "M440 30C490 14 560 16 600 34C620 44 590 62 550 64C510 66 470 60 445 50C432 44 430 36 440 30Z";

const CONTOUR_SCALES = [0.82, 0.64, 0.46, 0.28];

type Continent = { id: string; d: string; cx: number; cy: number };

const CONTINENTS: Continent[] = [
  { id: "kalimdor", d: KALIMDOR, cx: 265, cy: 280 },
  { id: "eastern-kingdoms", d: EASTERN_KINGDOMS, cx: 745, cy: 275 },
  { id: "northrend", d: NORTHREND, cx: 520, cy: 42 },
];

type Props = {
  raids: readonly RaidInstance[];
  label: string;
  playersLabel: string;
  /** Lien de chaque point de raid (ex. ancre du calendrier). */
  hrefFor: (raid: RaidInstance) => string;
  highlight?: string;
  /** Lieux où un raid est programmé : leur point brille en vert et pulse. */
  scheduled?: readonly string[];
  /** Mention ajoutée au libellé accessible d'un lieu programmé. */
  scheduledLabel?: string;
};

/** Décalages d'animation, en classes statiques (aucun style inline : CSP). */
const PULSE_DELAYS = [
  "[animation-delay:0s]",
  "[animation-delay:-0.8s]",
  "[animation-delay:-1.6s]",
  "[animation-delay:-2.4s]",
  "[animation-delay:-0.4s]",
  "[animation-delay:-1.2s]",
  "[animation-delay:-2s]",
  "[animation-delay:-2.8s]",
];

export function AzerothMap({
  raids,
  label,
  playersLabel,
  hrefFor,
  highlight,
  scheduled = [],
  scheduledLabel,
}: Props) {
  return (
    <svg
      viewBox="0 0 1000 560"
      role="group"
      aria-label={label}
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
    >
      <title>{label}</title>

      {/* Lueur des lieux programmés : un dégradé radial plutôt qu'un filtre CSS,
          que Safari n'applique pas aux éléments SVG. */}
      <defs>
        <radialGradient id="raid-glow-gradient">
          <stop offset="0" className="raid-glow-stop" stopOpacity="0.9" />
          <stop offset="0.35" className="raid-glow-stop" stopOpacity="0.45" />
          <stop offset="1" className="raid-glow-stop" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Quadrillage */}
      <g stroke="var(--color-line)" strokeWidth="0.5" opacity="0.6">
        {Array.from({ length: 21 }, (_, i) => (
          <line key={`v${i}`} x1={i * 50} y1="0" x2={i * 50} y2="560" />
        ))}
        {Array.from({ length: 12 }, (_, i) => (
          <line key={`h${i}`} x1="0" y1={i * 50} x2="1000" y2={i * 50} />
        ))}
      </g>

      {/* Maelström */}
      <g fill="none" stroke="var(--color-line-strong)" strokeWidth="0.75">
        {[10, 22, 36, 52].map((r) => (
          <circle key={r} cx="505" cy="290" r={r} />
        ))}
      </g>

      {/* Continents en courbes de niveau */}
      {CONTINENTS.map((c) => (
        <g key={c.id} data-continent={c.id}>
          <path
            d={c.d}
            fill="var(--color-surface)"
            stroke="var(--color-accent)"
            strokeWidth="1.25"
          />
          {CONTOUR_SCALES.map((s) => (
            <path
              key={s}
              d={c.d}
              fill="none"
              stroke="var(--color-accent)"
              strokeOpacity={0.12 + (1 - s) * 0.25}
              strokeWidth={0.75 / s}
              transform={`translate(${c.cx} ${c.cy}) scale(${s}) translate(${-c.cx} ${-c.cy})`}
            />
          ))}
        </g>
      ))}

      {/* Raids */}
      {raids.map((raid, index) => {
        const isHighlighted = raid.slug === highlight;
        const labelLeft = raid.map.x > 280 && raid.map.x < 500;
        const isScheduled = scheduled.includes(raid.slug);
        const name = `${raid.name}, ${raid.size} ${playersLabel}`;
        return (
          <a
            key={raid.slug}
            href={hrefFor(raid)}
            aria-label={isScheduled && scheduledLabel ? `${name}, ${scheduledLabel}` : name}
            className={isScheduled ? "raid-link is-scheduled" : "raid-link"}
            data-raid={raid.slug}
            data-scheduled={isScheduled || undefined}
          >
            {isHighlighted && (
              <circle
                cx={raid.map.x}
                cy={raid.map.y}
                r="7"
                fill="none"
                stroke="var(--color-accent)"
                className="pulse-ring"
              />
            )}
            {isScheduled && (
              <circle
                cx={raid.map.x}
                cy={raid.map.y}
                r="26"
                fill="url(#raid-glow-gradient)"
                className={`raid-glow ${PULSE_DELAYS[index % PULSE_DELAYS.length]}`}
              />
            )}
            {/* Halo et point décalés d'un raid à l'autre : les points ne pulsent pas en même temps. */}
            <circle
              cx={raid.map.x}
              cy={raid.map.y}
              r="7"
              fill="none"
              stroke="var(--color-glow)"
              strokeWidth="1"
              className={`raid-halo ${PULSE_DELAYS[index % PULSE_DELAYS.length]}`}
            />
            <circle
              cx={raid.map.x}
              cy={raid.map.y}
              r="7"
              fill="var(--color-bg)"
              stroke="var(--color-accent)"
              strokeWidth="1.5"
              className={`raid-dot ${PULSE_DELAYS[index % PULSE_DELAYS.length]}`}
            />
            <line
              x1={raid.map.x + (labelLeft ? 8 : -8)}
              y1={raid.map.y}
              x2={raid.map.x + (labelLeft ? 40 : -40)}
              y2={raid.map.y - 14 - index * 4}
              stroke="var(--color-accent)"
              strokeWidth="0.75"
            />
            <text
              x={raid.map.x + (labelLeft ? 44 : -44)}
              y={raid.map.y - 14 - index * 4}
              textAnchor={labelLeft ? "start" : "end"}
              dominantBaseline="middle"
              fill="var(--color-fg)"
              fontSize="13"
              className="raid-label font-mono"
            >
              {raid.name.toUpperCase()} · {raid.size}
            </text>
          </a>
        );
      })}
    </svg>
  );
}
