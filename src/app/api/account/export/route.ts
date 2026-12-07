import { exportUserData } from "@/server/account/repository";
import { requireActionRole, type CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** Export des données du joueur connecté en JSON (droit d'accès et portabilité, RGPD). */
export async function GET() {
  let current: CurrentUser;
  try {
    // Refusé pendant l'aperçu d'un vrai joueur : on n'exporte que ses propres données.
    current = await requireActionRole("pending");
  } catch {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const data = await exportUserData(db(), current.id);
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2), {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="elysion-mes-donnees-${day}.json"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
