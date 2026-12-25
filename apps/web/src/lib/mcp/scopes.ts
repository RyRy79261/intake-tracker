/**
 * MCP connector scopes.
 *
 * `intake-tracker:read` covers the query tools; `intake-tracker:write` the
 * log tools. `intake-tracker:journal` is needed on top of those for the
 * medical journal: a grant approved before the connector could reach the
 * journal does not hold it, so the user approves journal access before
 * Claude reads a word. `intake-tracker:care` is the same for doctor access:
 * those tools give another person a view of the records, so an older grant
 * must be approved again before it can use them. A client that names no scope
 * (claude.ai sends none) gets all four, and the consent screen lists all four.
 * A client can still ask for fewer.
 */
export const SUPPORTED_SCOPES = [
  "intake-tracker:read",
  "intake-tracker:write",
  "intake-tracker:journal",
  "intake-tracker:care",
] as const;
export type Scope = (typeof SUPPORTED_SCOPES)[number];

export const READ_SCOPE: Scope = "intake-tracker:read";
export const WRITE_SCOPE: Scope = "intake-tracker:write";
export const JOURNAL_SCOPE: Scope = "intake-tracker:journal";
export const CARE_SCOPE: Scope = "intake-tracker:care";

/** Granted when the request names no supported scope. */
export const DEFAULT_SCOPES: readonly Scope[] = SUPPORTED_SCOPES;

export function parseScopeString(scope: string | null | undefined): Scope[] {
  if (!scope) return [...DEFAULT_SCOPES];
  const requested = scope.split(/\s+/).filter(Boolean);
  const allowed = requested.filter((s): s is Scope =>
    (SUPPORTED_SCOPES as readonly string[]).includes(s),
  );
  return allowed.length > 0 ? allowed : [...DEFAULT_SCOPES];
}

export function serialiseScopes(scopes: Scope[]): string {
  return scopes.join(" ");
}

export function hasScope(granted: string, required: Scope): boolean {
  return granted.split(/\s+/).includes(required);
}
