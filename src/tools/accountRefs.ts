import * as ynab from "ynab";
import { rankMatches } from "./match.js";

/**
 * Lets the read and report tools take an account by name as well as by id, so
 * a model can pass "checking" without first listing accounts. Names go through
 * the same matcher as the write tools' accountName (`match.ts`).
 *
 * Rules, in order:
 * - A value equal to an account's id (ignoring case and surrounding spaces) is
 *   that account. An id always wins over a name.
 * - A value shaped like a YNAB id (a UUID) that is no account's id is an
 *   unknown id; it is never matched as a name.
 * - Anything else is a name, scored like the write tools' accountName.
 *   Among the best-scoring accounts an open one beats a closed one. A tie
 *   that is left is an error that names the tied accounts; no match is an
 *   error that lists the accounts.
 * Deleted accounts are never matched.
 */

export interface AccountLike {
  id: string;
  name: string;
  closed?: boolean;
  deleted?: boolean;
}

export interface AccountRef<T extends AccountLike> {
  /** The value as it was given. */
  input: string;
  account: T;
  /** "name" when the value was matched as a name rather than equal to the id. */
  by: "id" | "name";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True when the value has the shape of a YNAB id, so it is never read as a name. */
export function looksLikeAccountId(value: string): boolean {
  return UUID.test(value.trim());
}

function describeAccounts(accounts: AccountLike[]): string {
  const live = accounts.filter((account) => !account.deleted);
  if (live.length === 0) return "none";
  const names = live
    .slice(0, 25)
    .map((account) => (account.closed ? `${account.name} (closed)` : account.name));
  return names.join(", ") + (live.length > 25 ? ", ..." : "");
}

/** Resolves one account id or name. Throws with a message a model can act on. */
export function resolveAccountRef<T extends AccountLike>(value: string, accounts: T[]): AccountRef<T> {
  const query = value.trim();
  const live = accounts.filter((account) => !account.deleted);
  if (!query) throw new Error(`An account was given as an empty string. Accounts in this plan: ${describeAccounts(live)}.`);

  const byId = live.find((account) => account.id.toLowerCase() === query.toLowerCase());
  if (byId) return { input: value, account: byId, by: "id" };

  if (looksLikeAccountId(query)) {
    throw new Error(`Unknown account id: ${query}. Accounts in this plan: ${describeAccounts(live)}. An account name works too.`);
  }

  // An exact name, ignoring case, wins outright. The scorer below keeps only
  // a-z and 0-9, so without this "Savings" would tie with "💰 Savings" and a
  // name in another script, such as "Сбербанк", would match nothing.
  const exact = live.filter((account) => account.name.trim().toLowerCase() === query.toLowerCase());
  const exactOpen = exact.filter((account) => !account.closed);
  const exactPick = exactOpen.length === 1 ? exactOpen[0] : exactOpen.length === 0 && exact.length === 1 ? exact[0] : undefined;
  if (exactPick) return { input: value, account: exactPick, by: "name" };

  // Same scoring as the write tools' accountName (match.ts). Among the best
  // matches an open account beats a closed one, so a closed "Old Checking"
  // does not make "checking" ambiguous, but an exact closed name still beats
  // a looser open one.
  const ranked = rankMatches(query, live);
  if (ranked.length === 0) {
    throw new Error(`No account matching "${query}". Accounts in this plan: ${describeAccounts(live)}.`);
  }
  const best = ranked.filter((match) => match.score === ranked[0].score);
  const bestOpen = best.filter((match) => !match.item.closed);
  const tied = bestOpen.length > 0 ? bestOpen : best;
  if (tied.length > 1) {
    throw new Error(
      `"${query}" is ambiguous - it matches several accounts equally well: ${tied.map((match) => match.item.name).join(", ")}. ` +
      "Pass the account's full name or its id."
    );
  }
  return { input: value, account: tied[0].item, by: "name" };
}

/**
 * Resolves several ids or names at once. Every value that fails is reported in
 * one error, so a model can fix them all in its next call.
 */
export function resolveAccountRefs<T extends AccountLike>(values: string[], accounts: T[]): AccountRef<T>[] {
  const resolved: AccountRef<T>[] = [];
  const problems: string[] = [];
  for (const value of values) {
    try {
      resolved.push(resolveAccountRef(value, accounts));
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (problems.length > 0) throw new Error(problems.join(" "));
  return resolved;
}

/**
 * Resolves a single account filter for a tool that otherwise does not need
 * the account list. A value shaped like an id is passed through as before,
 * with no extra request; anything else costs one read of the accounts.
 */
export async function resolveAccountFilter(
  value: string,
  planId: string,
  api: ynab.API
): Promise<{ id: string; matchedName?: string }> {
  // YNAB ids are lowercase; an id typed in capitals still finds its account.
  if (looksLikeAccountId(value)) return { id: value.trim().toLowerCase() };
  const accounts = (await api.accounts.getAccounts(planId)).data.accounts;
  const ref = resolveAccountRef(value, accounts);
  return ref.by === "name" ? { id: ref.account.id, matchedName: ref.account.name } : { id: ref.account.id };
}
