/** Quantité d'une ressource : « × 20 », « Un maximum », ou rien si non précisée. */
export function ResourceQuantity({
  resource,
  dict,
}: {
  resource: { quantity: number | null; quantityMax: boolean };
  dict: { quantity: string; quantityMax: string };
}) {
  if (resource.quantityMax) {
    return (
      <span className="font-mono text-xs uppercase tracking-wider text-accent">
        {dict.quantityMax}
      </span>
    );
  }
  if (resource.quantity === null) return null;
  return (
    <span className="font-mono text-xs text-muted">
      {dict.quantity.replace("{n}", String(resource.quantity))}
    </span>
  );
}
