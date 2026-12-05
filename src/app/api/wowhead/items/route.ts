import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AuthorizationError, requireActionRole } from "@/server/auth/session";
import { searchWowheadItems } from "@/server/integrations/wowhead";

const querySchema = z.object({
  q: z
    .string()
    .transform((v) => v.trim())
    .pipe(z.string().min(2).max(60)),
  lang: z.enum(["fr", "en"]),
});

/**
 * Suggestions d'objets Wowhead pour le formulaire des ressources.
 * Réservé aux officiers : ce n'est pas un relais ouvert vers Wowhead.
 */
export async function GET(request: NextRequest) {
  try {
    await requireActionRole("officer");
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    throw error;
  }
  const parsed = querySchema.safeParse({
    q: request.nextUrl.searchParams.get("q") ?? "",
    lang: request.nextUrl.searchParams.get("lang") ?? "",
  });
  if (!parsed.success) return NextResponse.json({ items: [] });
  try {
    const items = await searchWowheadItems(parsed.data.q, parsed.data.lang);
    return NextResponse.json({ items }, { headers: { "cache-control": "private, max-age=300" } });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }
}
