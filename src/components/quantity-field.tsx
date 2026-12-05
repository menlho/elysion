"use client";
import { useId, useState } from "react";
import { MAX_QUANTITY } from "@/lib/resources/schema";
import { inputClass } from "@/components/ui";

export type QuantityLabels = { quantity: string; quantityMax: string; quantityHint: string };

/**
 * Quantité d'une ressource, ou « Un maximum » pour une quantité indéfinie.
 * Cocher la case désactive le nombre ; le serveur l'ignore de toute façon.
 */
export function QuantityField({
  labels,
  defaultQuantity = null,
  defaultMax = false,
}: {
  labels: QuantityLabels;
  defaultQuantity?: number | null;
  defaultMax?: boolean;
}) {
  const id = useId();
  const [max, setMax] = useState(defaultMax);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-4">
        <label htmlFor={`${id}-qty`} className="block text-xs uppercase tracking-widest text-muted">
          {labels.quantity}
          <input
            id={`${id}-qty`}
            name="quantity"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_QUANTITY}
            step={1}
            required={!max}
            disabled={max}
            defaultValue={defaultQuantity ?? undefined}
            aria-describedby={`${id}-hint`}
            className={`${inputClass} mt-1 w-28 font-mono disabled:opacity-40`}
          />
        </label>
        <label className="flex cursor-pointer items-center gap-2 py-2 text-sm">
          <input
            type="checkbox"
            name="quantityMax"
            checked={max}
            onChange={(e) => setMax(e.target.checked)}
            className="size-4 accent-accent"
          />
          {labels.quantityMax}
        </label>
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted">
        {labels.quantityHint}
      </p>
    </div>
  );
}
