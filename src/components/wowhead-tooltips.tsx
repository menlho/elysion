import { headers } from "next/headers";
import { WOWHEAD_ORIGINS } from "@/lib/security/csp";

/**
 * Charge les infobulles Wowhead avec le nonce CSP de la requête.
 * `defer` garantit l'ordre : la configuration avant le script Wowhead.
 */
export async function WowheadTooltips() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <>
      <script nonce={nonce} src="/wowhead-config.js" defer />
      <script nonce={nonce} src={`${WOWHEAD_ORIGINS.script}/js/tooltips.js`} defer />
    </>
  );
}
