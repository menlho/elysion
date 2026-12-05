import "server-only";
import { auth, BATTLENET_PROVIDER } from "@/server/auth";

/** Compte Battle.net lié à la session courante, ou null. */
export async function findBattlenetAccount(requestHeaders: Headers) {
  const accounts = await auth().api.listUserAccounts({ headers: requestHeaders });
  return accounts.find((a) => a.providerId === BATTLENET_PROVIDER) ?? null;
}

/** Jeton d'accès Battle.net valide de la session courante (lève une erreur sinon). */
export async function getBattlenetAccessToken(requestHeaders: Headers): Promise<string> {
  const account = await findBattlenetAccount(requestHeaders);
  if (!account) throw new Error("Battle.net non lié");
  const token = await auth().api.getAccessToken({
    body: { accountId: account.id },
    headers: requestHeaders,
  });
  if (!token.accessToken) throw new Error("Jeton Battle.net absent");
  return token.accessToken;
}
