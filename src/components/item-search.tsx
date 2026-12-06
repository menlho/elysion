"use client";
import { useEffect, useId, useRef, useState } from "react";
import {
  highlightParts,
  MAX_SUGGESTIONS,
  normalize,
  rankSuggestions,
} from "@/lib/resources/item-search";
import { itemIconUrl, qualityClass } from "@/lib/resources/quality";

export type ItemSuggestion = { id: number; name: string; quality: number; icon: string | null };

export type ItemSearchLabels = {
  search: string;
  placeholder: string;
  language: string;
  loading: string;
  noResult: string;
  unavailable: string;
  selected: string;
  clear: string;
};

const DEBOUNCE_MS = 180;

function ItemIcon({ icon, size }: { icon: string | null; size: "sm" | "md" }) {
  const box = size === "md" ? "size-9" : "size-7";
  if (!icon)
    return (
      <span aria-hidden="true" className={`inline-block shrink-0 border border-line ${box}`} />
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={itemIconUrl(icon)}
      alt=""
      width={size === "md" ? 36 : 28}
      height={size === "md" ? 36 : 28}
      loading="lazy"
      className={`shrink-0 border border-line-strong ${box}`}
    />
  );
}

/**
 * Barre de recherche d'objets avec suggestions Wowhead (motif ARIA « combobox »).
 * Envoie `name` et `itemId` au formulaire parent ; sans choix, le nom tapé reste utilisable.
 */
export function ItemSearch({
  labels,
  defaultLang,
  defaultName = "",
  defaultItemId = null,
  defaultIcon = null,
  defaultQuality = null,
  fetchImpl = fetch,
}: {
  labels: ItemSearchLabels;
  defaultLang: "fr" | "en";
  defaultName?: string;
  defaultItemId?: number | null;
  defaultIcon?: string | null;
  defaultQuality?: number | null;
  fetchImpl?: typeof fetch;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const [lang, setLang] = useState<"fr" | "en">(defaultLang);
  const [query, setQuery] = useState(defaultName);
  const [itemId, setItemId] = useState<number | null>(defaultItemId);
  const [selectedIcon, setSelectedIcon] = useState<string | null>(defaultIcon);
  const [selectedQuality, setSelectedQuality] = useState<number | null>(defaultQuality);
  const [results, setResults] = useState<ItemSuggestion[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const controller = useRef<AbortController | null>(null);
  // Réponses déjà reçues, par langue et saisie : revenir en arrière est instantané.
  const cache = useRef(new Map<string, ItemSuggestion[]>());

  // Annule toute recherche en cours quand le composant disparaît.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      controller.current?.abort();
    },
    [],
  );

  function search(value: string, language: "fr" | "en") {
    if (timer.current) clearTimeout(timer.current);
    controller.current?.abort();
    const q = value.trim();
    if (q.length < 2) {
      setResults([]);
      setState("idle");
      return;
    }
    const key = `${language}:${normalize(q)}`;
    const cached = cache.current.get(key);
    if (cached) {
      setResults(cached);
      setState("done");
      setActive(-1);
      setOpen(true);
      return;
    }
    // Suggestions immédiates à partir des objets déjà reçus, en attendant Wowhead.
    const known = [...cache.current.entries()]
      .filter(([k]) => k.startsWith(`${language}:`))
      .flatMap(([, items]) => items);
    const instant = rankSuggestions(q, known, language, MAX_SUGGESTIONS, { strict: true });
    setResults(instant);
    setState("loading");
    setActive(-1);
    if (instant.length > 0) setOpen(true);
    const current = new AbortController();
    controller.current = current;
    timer.current = setTimeout(async () => {
      try {
        const res = await fetchImpl(
          `/api/wowhead/items?q=${encodeURIComponent(q)}&lang=${language}`,
          { signal: current.signal },
        );
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { items?: ItemSuggestion[] };
        const items = body.items ?? [];
        cache.current.set(key, items);
        setResults(items);
        setState("done");
        setActive(-1);
        setOpen(true);
      } catch (error) {
        if ((error as Error).name === "AbortError") return;
        setResults([]);
        setState("error");
        setOpen(true);
      }
    }, DEBOUNCE_MS);
  }

  function choose(item: ItemSuggestion) {
    setQuery(item.name);
    setItemId(item.id);
    setSelectedIcon(item.icon);
    setSelectedQuality(item.quality);
    setOpen(false);
    setActive(-1);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && results.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActive((i) => (i + 1) % results.length);
    } else if (event.key === "ArrowUp" && results.length > 0) {
      event.preventDefault();
      setActive((i) => (i <= 0 ? results.length - 1 : i - 1));
    } else if (event.key === "Enter" && open && active >= 0) {
      event.preventDefault();
      choose(results[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  // Pendant le chargement, la liste reste visible si des suggestions immédiates existent.
  const showList = open && state !== "idle" && (state !== "loading" || results.length > 0);

  return (
    <div className="space-y-2">
      <div className="flex items-end justify-between gap-2">
        <label
          htmlFor={`${id}-input`}
          className="block text-xs uppercase tracking-widest text-muted"
        >
          {labels.search}
        </label>
        <fieldset className="flex border border-line font-mono text-xs">
          <legend className="sr-only">{labels.language}</legend>
          {(["fr", "en"] as const).map((l) => (
            <label
              key={l}
              className={`cursor-pointer px-2 py-1 uppercase ${lang === l ? "bg-accent text-bg" : "text-muted hover:text-fg"}`}
            >
              <input
                type="radio"
                name={`${id}-lang`}
                value={l}
                checked={lang === l}
                onChange={() => {
                  setLang(l);
                  if (itemId === null) search(query, l);
                }}
                className="sr-only"
              />
              {l}
            </label>
          ))}
        </fieldset>
      </div>
      <div className="relative flex items-center gap-2">
        {itemId !== null && <ItemIcon icon={selectedIcon} size="md" />}
        <input
          id={`${id}-input`}
          name="name"
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${id}-opt-${active}` : undefined}
          autoComplete="off"
          required
          minLength={2}
          maxLength={80}
          value={query}
          placeholder={labels.placeholder}
          onChange={(e) => {
            setQuery(e.target.value);
            setItemId(null);
            setSelectedIcon(null);
            setSelectedQuality(null);
            search(e.target.value, lang);
          }}
          onKeyDown={onKeyDown}
          onFocus={() => results.length > 0 && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          className="w-full min-w-0 flex-1 border border-line bg-bg px-3 py-2 text-sm text-fg placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <input type="hidden" name="itemId" value={itemId ?? ""} />
        <input type="hidden" name="itemIcon" value={itemId !== null ? (selectedIcon ?? "") : ""} />
        <input
          type="hidden"
          name="itemQuality"
          value={itemId !== null && selectedQuality !== null ? String(selectedQuality) : ""}
        />
        {showList && (
          <ul
            id={listId}
            role="listbox"
            aria-label={labels.search}
            className="absolute top-full left-0 z-30 mt-px max-h-80 w-full overflow-y-auto border border-line-strong bg-surface"
          >
            {state === "error" && (
              <li className="px-3 py-2 text-sm text-warn">{labels.unavailable}</li>
            )}
            {state === "done" && results.length === 0 && (
              <li className="px-3 py-2 text-sm text-muted">{labels.noResult}</li>
            )}
            {results.map((item, index) => (
              <li
                key={item.id}
                id={`${id}-opt-${index}`}
                role="option"
                aria-selected={index === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(item);
                }}
                className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${index === active ? "bg-line" : "hover:bg-line"}`}
              >
                <ItemIcon icon={item.icon} size="sm" />
                <span className={qualityClass(item.quality)}>
                  {/* Nom lu d'un bloc par les lecteurs d'écran ; le surlignage est visuel. */}
                  <span className="sr-only">{item.name}</span>
                  <span aria-hidden="true">
                    {highlightParts(item.name, query).map((part, i) =>
                      part.match ? (
                        <strong
                          key={i}
                          className="font-semibold underline decoration-1 underline-offset-2"
                        >
                          {part.text}
                        </strong>
                      ) : (
                        <span key={i}>{part.text}</span>
                      ),
                    )}
                  </span>
                </span>
                <span className="ml-auto font-mono text-xs text-muted">#{item.id}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p aria-live="polite" className="text-xs text-muted">
        {state === "loading"
          ? labels.loading
          : itemId
            ? labels.selected.replace("{id}", String(itemId))
            : ""}
        {itemId && state !== "loading" && (
          <button
            type="button"
            onClick={() => {
              setItemId(null);
              setSelectedIcon(null);
              setSelectedQuality(null);
            }}
            className="ml-2 underline hover:text-fg"
          >
            {labels.clear}
          </button>
        )}
      </p>
    </div>
  );
}
