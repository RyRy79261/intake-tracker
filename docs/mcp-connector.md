# MCP Connector (claude.ai → intake-tracker)

## Goal

Connect the user's claude.ai web account (Pro/Max/Team/Enterprise) to their
intake-tracker data as a custom connector, so they can ask Claude questions
like "what was my average BP last week?" or "how many doses of X did I take
this month?", and have Claude log a meal or drink it already knows about
(a recipe researched in the chat, say) without retyping it in the app.

Authentication reuses the existing **Neon Auth + Google social** login — no
new credentials, no second account, no static tokens.

## Non-goals

- **Narrow writes only.** The connector can log entries and remove those it
  logged itself (see [Log tools](#log-tools)), and manage doctor access (see
  [Doctor access tools](#doctor-access-tools)). It cannot edit or delete
  anything the user logged, and cannot change prescriptions or settings.
- **No new identity provider.** Identity stays in Neon Auth. We are not
  adding Better Auth or any second auth library.
- **No Claude Desktop / Claude Code path.** This iteration targets
  claude.ai web only. (A bearer-token-only path for Claude Code is trivially
  addable later — same MCP server, alternative auth — but is out of scope.)

## Why this design (the constraint)

claude.ai's Custom Connectors UI only accepts a remote MCP server that
speaks **OAuth 2.1 with Dynamic Client Registration (RFC 7591)** plus PKCE.
There is no field to paste a Google token, an API key, or a long-lived
bearer. The MCP server **must act as the OAuth Authorization Server** from
claude.ai's perspective.

That does *not* mean we re-implement user identity — Neon Auth still owns
that. The MCP server is a thin OAuth AS that delegates "who is this user?"
to the existing Neon Auth Google sign-in flow.

## Two-layer auth model

1. **claude.ai ↔ MCP server** — OAuth 2.1 + DCR. claude.ai is the OAuth
   *client*. Our app is the OAuth *AS + resource server*. Tokens minted
   here are our tokens, scoped to one `userId`.
2. **User ↔ MCP server** — when claude.ai redirects the user to
   `/api/mcp/oauth/authorize`, our server checks the Neon Auth session
   cookie. If absent or invalid, it bounces through the existing
   `/api/auth/sign-in/social?provider=google` flow with a `callbackURL`
   pointing back to `/authorize`. After Google sign-in returns, the server
   has a verified `{ userId, email }`, runs the `ALLOWED_EMAILS` whitelist
   check, then mints a short-lived authorization code bound to that
   `userId` and redirects back to claude.ai.

User-visible result: click "Connect" in claude.ai → Google sign-in popup
(if not already signed in to intake-tracker in that browser) → consent
screen showing the requested scopes → done.

## End-to-end flow

```
┌──────────┐                                                    ┌────────────┐
│ claude.ai│                                                    │ User (web) │
└────┬─────┘                                                    └─────┬──────┘
     │                                                                │
     │ 1. User adds connector URL: https://intake.../api/mcp          │
     │ 2. GET /.well-known/oauth-protected-resource ──────────────────┐
     │ 3. GET /.well-known/oauth-authorization-server ────────────────┤
     │ 4. POST /api/mcp/oauth/register  (DCR)                         │
     │    ← { client_id, client_secret? }                             │
     │                                                                │
     │ 5. Redirect user → /api/mcp/oauth/authorize?                   │
     │       client_id=…&response_type=code&code_challenge=…&         │
     │       state=…&redirect_uri=https://claude.ai/api/...           │
     │                                                                │
     │                            ┌─── No Neon Auth session? ─────┐   │
     │                            ▼                               │   │
     │                  /auth?callbackURL=                        │   │
     │                    /api/mcp/oauth/authorize?...            │   │
     │                  + Set-Cookie: mcp_signin_retry (HttpOnly) │   │
     │                            │                               │   │
     │                            ├─→ Google → Neon Auth ─┐       │   │
     │                            │      returns to /auth ┘       │   │
     │                            │      (verifier exchange)      │   │
     │                            └─→ /auth forwards back ────────┘   │
     │                                                                │
     │                  Session OK → check ALLOWED_EMAILS             │
     │                            → mint auth_code (10 min TTL)       │
     │                            → 302 redirect_uri?code=…&state=…   │
     │                                                                │
     │ 6. POST /api/mcp/oauth/token                                   │
     │      grant_type=authorization_code&code=…&code_verifier=…      │
     │    ← { access_token, token_type: "Bearer", expires_in,         │
     │        refresh_token }                                         │
     │                                                                │
     │ 7. POST /api/mcp                                               │
     │    Authorization: Bearer <access_token>                        │
     │    body: JSON-RPC (initialize, tools/list, tools/call, …)      │
     │                                                                │
```

## Components to build

### 1. Drizzle schema additions (`src/db/schema.ts`)

Three new tables. All keyed on the existing `usersSync.id`.

```ts
// Dynamically-registered OAuth clients (one row per claude.ai install).
export const mcpOauthClients = pgTable("mcp_oauth_clients", {
  clientId: text("client_id").primaryKey(),
  clientSecretHash: text("client_secret_hash"), // null for public clients
  clientName: text("client_name").notNull(),
  redirectUris: text("redirect_uris").array().notNull(), // JSON-encoded list
  tokenEndpointAuthMethod: text("token_endpoint_auth_method").notNull(),
  scope: text("scope"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

// Short-lived authorization codes.
export const mcpAuthCodes = pgTable("mcp_auth_codes", {
  code: text("code").primaryKey(),                       // opaque random
  clientId: text("client_id").notNull(),
  userId: text("user_id").notNull()
    .references(() => usersSync.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  codeChallengeMethod: text("code_challenge_method").notNull(),
  scope: text("scope").notNull(),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(), // now + 10m
  consumed: boolean("consumed").notNull().default(false),
});

// Access + refresh tokens (hashed at rest).
export const mcpAccessTokens = pgTable("mcp_access_tokens", {
  tokenHash: text("token_hash").primaryKey(),           // sha256(token)
  refreshTokenHash: text("refresh_token_hash").unique(),
  clientId: text("client_id").notNull(),
  userId: text("user_id").notNull()
    .references(() => usersSync.id, { onDelete: "cascade" }),
  scope: text("scope").notNull(),
  expiresAt: bigint("expires_at", { mode: "number" }).notNull(),   // now + 1h
  refreshExpiresAt: bigint("refresh_expires_at", { mode: "number" }), // now + 30d
  revokedAt: bigint("revoked_at", { mode: "number" }),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});
```

Tokens are stored as SHA-256 hashes; the plaintext token is only ever in
the response body to claude.ai and in subsequent `Authorization` headers.

**Migration timestamp footgun** (per `CLAUDE.md`): today is before
2026-05-31, so the generated `_journal.json` entry's `when` may need a
hand-bump above `1780200000000` to actually apply. Confirm at generate time.

These tables do **not** participate in Dexie sync — they are server-only.
The `schema-parity` test ignores them automatically because there are no
matching Dexie interfaces.

### 2. Routes

```
src/app/api/mcp/
├── [transport]/
│   └── route.ts                              # main MCP endpoint (POST + GET-SSE)
├── .well-known/
│   ├── oauth-authorization-server/route.ts   # GET → AS metadata
│   └── oauth-protected-resource/route.ts     # GET → resource metadata
└── oauth/
    ├── register/route.ts                     # POST DCR
    ├── authorize/route.ts                    # GET (interactive)
    └── token/route.ts                        # POST (token exchange + refresh)
```

Next.js routes the well-known files via the `.well-known` segment. Note that
Next won't serve `.well-known` from the file system root by default — the
filename above puts it under `/api/mcp/.well-known/...`, which is what the
authorization-server-metadata URL in our protected-resource response will
point to.

#### `[transport]/route.ts` — MCP server

Uses `mcp-handler` 2 (Vercel Labs adapter, on MCP SDK v2 —
`@modelcontextprotocol/server`) for the JSON-RPC plumbing. It serves the
stateless 2026-07-28 protocol and answers 2025-era Streamable HTTP clients
through the SDK's legacy fallback, from the same handler. It serves whatever
route it is mounted on, so the route only answers the `mcp` segment
(`/api/mcp/mcp`, the URL connectors are configured with):

```ts
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { z } from "zod";

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "get_today_summary",
      { description: "...", inputSchema: z.object({ timezone: z.string().optional() }) },
      async (args, ctx) => {
        const userId = ctx.http?.authInfo?.extra?.userId; // set by verifyToken
        // ...
      },
    );
    // ... other read-only tools (src/lib/mcp/tools.ts)
  },
  { serverInfo: { name: "intake-tracker", version: "1.0.0" } },
);

const authed = withMcpAuth(handler, verifyToken, {
  required: true,
  resourceMetadataPath: "/.well-known/oauth-protected-resource",
});
```

`requireMcpAuth` parses the `Authorization: Bearer` header, hashes the
token, looks it up in `mcpAccessTokens`, verifies `expiresAt > now()` and
`revokedAt IS NULL`, and returns `{ userId, scope }`. On failure it throws
a 401 with `WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource"`
so claude.ai knows where to discover OAuth metadata.

#### `oauth/register/route.ts` — DCR

Accepts the [RFC 7591](https://datatracker.ietf.org/doc/html/rfc7591)
client metadata POST, generates `client_id` (random 24 bytes, base64url)
and — for confidential clients only — `client_secret`. Stores in
`mcpOauthClients`. Returns the standard DCR response. No prior
authentication required (this is how DCR is supposed to work for public
MCP servers).

Hardening: rate-limit by IP, cap stored clients per IP per day (e.g. 10),
and reject `redirect_uris` that don't match the known claude.ai pattern
(`https://claude.ai/api/organizations/*/mcp/callback`) — defense in depth
against a rogue actor harvesting auth codes.

#### `oauth/authorize/route.ts` — interactive

Validates query params (client_id exists, redirect_uri ∈ registered set,
response_type=code, PKCE present, scope ⊆ supported set). Then:

```ts
const session = await auth.getSession({ request });
if (!session?.user) {
  // At most one automatic trip through sign-in: the marker cookie is
  // server-issued (HttpOnly) so a crafted request can't claim to have
  // made that trip already. See the login-loop entry under Failure modes.
  const callbackURL = `/api/mcp/oauth/authorize?${request.nextUrl.searchParams}`;
  const signInUrl = `${origin}/auth?callbackURL=${encodeURIComponent(callbackURL)}`;
  const attempt = attemptFingerprint(params.client_id, params.state);
  if (request.cookies.get("mcp_signin_retry")?.value === attempt) {
    // Terminal page, no auto-redirect. The marker is spent on the way out
    // so the next attempt gets its own trip through sign-in.
    return clearRetryMarker(renderSignInRequired(signInUrl));
  }
  return setRetryMarker(
    NextResponse.redirect(signInUrl, { status: 302 }),
    origin,
    attempt,
  );
}

if (!getAllowedEmails().includes(session.user.email.toLowerCase())) {
  return renderError("access_denied", "Email not on whitelist");
}

const code = randomBytes(24).toString("base64url");
await db.insert(mcpAuthCodes).values({
  code, clientId, userId: session.user.id, redirectUri,
  codeChallenge, codeChallengeMethod, scope,
  expiresAt: Date.now() + 10 * 60_000, consumed: false,
});

return NextResponse.redirect(
  `${redirectUri}?code=${code}&state=${encodeURIComponent(state)}`,
);
```

A minimal consent screen (one HTML render) is shown before the redirect so
the user sees "claude.ai is requesting read access to your intake-tracker
data" with an Approve / Deny button. Consent is rendered on every attempt —
skip-with-cookie auto-approval was considered and deliberately not built,
since showing the screen once per code is the more transparent behaviour.
The screen's list of shared data is generated from `MCP_TOOL_CONSENT` in
`src/lib/mcp/tool-catalog.ts`, which also types the registered tool names,
so a new tool can't ship without a consent line.

#### `oauth/revoke/route.ts` and `/api/mcp/connections`

- `POST /api/mcp/oauth/revoke` — RFC 7009. The client presents an access or
  refresh token plus its credentials; either token revokes the pair (sets
  `revokedAt`). Always 200 for an unknown token. Advertised as
  `revocation_endpoint` in the authorization-server metadata.
- `GET/DELETE /api/mcp/connections` — session-authenticated. Lists the
  user's live grants per client and revokes all of them, or one client's
  (`?clientId=`). Backs Settings → Privacy & Security → Claude connections.
- `purgeExpired` (expired codes, revoked tokens, tokens past
  `refreshExpiresAt`) runs opportunistically from the token endpoint, at
  most once an hour per instance.

#### `oauth/token/route.ts`

Two grants:
- `authorization_code` — verify code is valid, unconsumed, not expired,
  client matches, redirect_uri matches, PKCE verifier hashes to the stored
  challenge. Mark consumed (atomic update with `WHERE consumed = false`
  guard against replay). Mint access + refresh tokens.
- `refresh_token` — verify refresh token hash, not revoked, not expired.
  Mint new access token; optionally rotate refresh token (recommended —
  on rotation, revoke the old one).

### 3. Read-only tools

All live in `src/lib/mcp/tools/` as plain async functions that take a
`userId` and return JSON-serialisable objects. The Postgres queries reuse
the existing patterns from `src/lib/analytics-service.ts` and
`src/app/api/sync/pull/route.ts` — same user-scoping, same indexes.

| Tool | Description | Backing query |
|------|-------------|---------------|
| `get_today_summary` | Water / sodium / sugar / potassium totals, latest BP/weight, today's dose slots (taken / skipped / outstanding by `scheduledDate`) | aggregate for the day-start-hour window in the user's zone (tool arg, else `push_subscriptions.timezone`, else UTC) |
| `query_intake_history` | water/sodium/sugar/potassium records over [start, end] (stored type `salt` is reported as `sodium`) | `intakeRecords` |
| `query_weight_history` | weight points + 7-day avg over [start, end] | `weightRecords` |
| `query_blood_pressure_history` | systolic/diastolic/HR points + 7-day avg | `bloodPressureRecords` |
| `query_eating_history` | food log entries; `groupId` links to substances (query separately) | `eatingRecords` |
| `query_substance_history` | caffeine/alcohol records (mg, standard drinks, ABV%) over [start, end], filterable by type | `substanceRecords` |
| `query_urination_history` | urination events + volume estimate over [start, end] | `urinationRecords` |
| `list_medications` | active prescriptions + the ONE effective phase (titration overrides maintenance, via `selectEffectivePhases`) + its schedules | `prescriptions` + `medicationPhases` + `phaseSchedules` |
| `list_titration_plans` | titration plans (title, condition, status, warnings) | `titrationPlans` |
| `list_recent_doses` | last N dose log entries with prescription names | `doseLogs` |
| `get_inventory_status` | pill counts + days-of-supply per prescription | `inventoryItems` |
| `query_defecation_history` | bowel movements + amount estimate over [start, end] | `defecationRecords` |
| `query_journal` | journal entries over [start, end]; `words`/`finding` decrypted with the field vault, as the sync pull does. Needs `intake-tracker:journal` | `journalEntries` |
| `get_profile` | conditions (newest live profile row, only while `shareConditionsWithAI` is on) + daily limits, day-start hour, week start, home zone | `userProfile` + `userSettings` |
| `list_insight_reports` | saved AI analyses, newest first | `insightReports` |

Each tool's Zod input schema enforces date-range sanity (`end >= start`,
range ≤ 1 year, etc.) so a malformed claude.ai call can't run an unbounded
scan.

### Log tools

Registered by `registerWriteTools` (`src/lib/mcp/tools.ts`), backed by
`src/lib/mcp/writes.ts`, and gated on the `intake-tracker:write` scope.

| Tool | Writes | Same shape as |
|------|--------|---------------|
| `log_food` | one eating record (`grams`, `note`) + its water content and sodium/sugar/potassium intakes, one `groupId`, `groupSource='mcp_food'` | the Food card (`addComposableEntry`) |
| `log_drink` | the water row (full volume) + solutes + caffeine/alcohol substances, one `groupId`, `groupSource='mcp_drink'` | the Drink module (`logDrink`) |
| `delete_logged_entry` | tombstones every live row of a group, only when every row's `groupSource` starts `mcp_` | — |
| `log_sodium` | one `salt` intake (sodium mg) with `sodiumSource`/`sourceAmount`/`sourceUnit` | the Food card's sodium entry |
| `log_weight` / `log_blood_pressure` | one weight / BP row (BP defaults sitting, left arm) | `addWeightRecord` / `addBloodPressureRecord` |
| `log_urination` / `log_defecation` | one estimate row | `addEstimateRecord` |
| `add_journal_entry` | needs `intake-tracker:journal`; one journal entry, `words`/`finding` encrypted (`encryptRowFields`); returns `journalNotices` | `buildJournalEntry` |
| `log_dose` | taken / skipped / not_taken on a scheduled slot, with the stock transaction and dose snapshot | `takeDose` / `skipDose` / `untakeDose` / `unskipDose` |
| `log_extra_medicine` | a PRN dose of a listed medicine (stock follows) or an unlisted one | `logPrnDose` / `logUnlistedDose` |
| `refill_stock` | a refill transaction on the active stock item | `adjustStock` |
| `delete_logged_record` | tombstones one row by kind + id, only when `deviceId='mcp-connector'`; a journal entry is blanked; an extra dose's stock goes back | — |

Single-row writes live in `src/lib/mcp/record-writes.ts`, medication writes in
`src/lib/mcp/medication-writes.ts` (tools in `medication-tools.ts`). The
connector covers what the voice log covers. It never creates or edits
prescriptions, phases, schedules, stock items, titration plans, the profile or
settings. It never deletes a row the user logged, and `log_dose` undoes only a
take or skip the connector made.

The journal has its own scope, `intake-tracker:journal`, on top of read or
write. A grant approved before the connector could reach the journal lacks it:
the journal tools answer with a message to reconnect, and the consent screen
lists the journal only when the scope is asked for (claude.ai asks for every
scope by naming none).

The tools write straight to the server mirror tables. Each row carries
`deviceId='mcp-connector'` and a fresh `serverUpdatedAt`, so the app's next
pull (on start, on focus, when the device comes online) brings it down like a
row another device pushed. The rows of one entry go in atomically (a Neon HTTP
batch). Field ranges come from the voice item contract (`VOICE_ITEM_SPEC` in
`@intake/core/voice-items`), so a value the app refuses can't come in here;
the time must not be in the future or more than a year back. The tool
descriptions tell the model to log the portion eaten, not the whole recipe,
and to state the values before logging. The audit row keeps the numeric
arguments only, never the free-text description.

A token granted before the write scope existed stays read-only: the log
tools answer with a message to reconnect the connector, and the user approves
the new access on the consent screen.

### Doctor access tools

`src/lib/mcp/care-tools.ts` (tools) and `src/lib/mcp/care.ts` (work) cover
everything the Care window does. They call the same functions and schemas as
`/api/care/*`; the rules of who sees what stay in `src/lib/server/care/`.

| Tool | Care window | Also needs |
|------|-------------|------------|
| `list_doctors` | the list | read |
| `get_doctor_log` | Who looked | read |
| `get_doctor_link` | Link and code | read |
| `count_shareable_records` | the numbers in the Filter | read |
| `preview_doctor_access` | Preview as doctor | read |
| `add_doctor` | Give access | write |
| `update_doctor` | Edit, Set a new code, Give access again | write |
| `email_doctor` | Send the email again | write |
| `revoke_doctor` / `remove_doctor` | Revoke access / Remove | write |

- **Scope:** all need `intake-tracker:care`. If the journal is among the
  metrics, `intake-tracker:journal` too: otherwise a connection without it
  could share the journal with an address it reads.
- **Days, or days with a time:** `logs_from`, `logs_to` and `access_ends` are calendar
  days in the user's zone, last day included, or a day with a time
  (`2027-01-12T08:00`): the doctor sees what was logged before the end time. The
  zone is saved with them, and stays while one of the log limits does: a time given
  in another `timezone` is the same moment, written in the saved zone. `null` is no limit; left out of
  `update_doctor` keeps the exact old moment. A journal entry with only a day is
  left out when a time cuts through that day. `logs_from` must always be given
  to `add_doctor`, so "everything" is never the result of forgetting it.
- **Refusals** come back as `{ ok: false, message }`.
- **Retries:** an address already on the list is refused unless
  `allow_same_email` is set, so a repeated call gives no second access.
- **Email:** giving access, giving it again and a new address email the doctor
  at once (`emailed` in the answer; null when a change sends nothing).
- **The code** is returned once, by the call that set it, and goes in that
  email unless `email_code` is false (a shared inbox). A new code is emailed
  too. `email_doctor` puts it in again when it gets the current `code`.
  `code_emailed` says whether it went out. One that is
  easy to guess (`isWeakCode` in `lib/care/contract.ts`) comes back as
  `ok: false`, from the app too.
- **`patient_name`** left out is the name in the user's account
  (`neon_auth."user"`). With none there, `add_doctor` is refused: nothing
  guesses it.
- **Hostile text:** Claude may read the address from an email. See Doctor
  access in `SECURITY.md`.

### 4. Audit logging

Every successful `tools/call` writes a server-side audit row (a new
`mcpAuditLogs` table or extension of the existing `auditLogs` schema with
`source='mcp'`). Captured: `userId`, `clientId`, tool name, input args
(redacted of any PII fields), timestamp, success/error.

This is the user's only window into "what did Claude actually look at?",
so it should be queryable from a settings page in a follow-up PR.

### 5. Settings UI affordance (follow-up, not blocking)

A small section in `/settings` showing connected MCP clients (rows from
`mcpOauthClients`) with a "Revoke" button that nukes their tokens. Out of
scope for the first PR; OAuth revocation flow is enough to land first.

## Token lifetimes

| Token | TTL | Notes |
|-------|-----|-------|
| Auth code | 10 min | single-use, atomic consume |
| Access token | 1 hour | hash-stored, no rotation |
| Refresh token | 30 days | hash-stored, **rotated on every use** |

If the refresh token is stolen and used, the legitimate client's next
refresh fails — surfacing the compromise immediately. The user can then
revoke from settings.

## Scopes

- `intake-tracker:read` — read access to all user-scoped tables listed
  above.
- `intake-tracker:write` — the log tools.
- `intake-tracker:journal` — the medical journal, on top of read or write.
- `intake-tracker:care` — doctor access, on top of read or write.

A request that names no scope (claude.ai sends none) gets all four, and the
consent screen lists what Claude can read and what it can log. A client that
asks for `intake-tracker:read` alone gets a read-only grant, and the screen
says so. Refresh keeps the scope of the original grant.

## Failure modes & edge cases

- **User signs in to Google with a non-whitelisted email.** Authorize
  endpoint shows `access_denied`. Don't leak whether the email is in
  Neon Auth at all — same error either way.
- **Signed-out user starts the connector flow.** The authorize endpoint
  bounces to `/auth`, never to an API route, and never more than once.
  Two rules make that hold, both of which existed as bugs first:
  1. The sign-in return trip must land on a **page**. Neon Auth appends
     `?neon_auth_session_verifier=` to `callbackURL`, and only a page load
     (client SDK) or `auth.middleware()` can trade that for a session
     cookie — neither runs on `/api/mcp/oauth/authorize`. So SignInForm
     hands Neon Auth its own URL when the destination is an API route and
     forwards afterwards (`signInReturnTarget`, `src/lib/auth-callback.ts`).
  2. The bounce sets a short-lived HttpOnly `mcp_signin_retry` cookie
     scoped to this route, holding a fingerprint of the attempt
     (`client_id` + `state`, hashed) rather than a bare flag — a marker
     left by an abandoned attempt must not dead-end a different one. Arriving here signed out with that marker set
     renders a terminal "sign in to continue" page instead of redirecting
     again, so a sign-in that leaves no cookie (blocked cookies in an
     in-app browser, say) dead-ends visibly rather than ping-ponging the
     user through the login form forever. The marker is server-issued, not
     a query param: everything in the query string is caller-supplied, and
     a caller must not be able to assert its way past its own sign-in trip.
     It is cleared both on the terminal page and on a successful consent
     render, so the next attempt starts clean.
- **claude.ai retries DCR.** Each retry creates a new `client_id` row.
  Acceptable (small table, can be GC'd by a daily cron after 30 days of
  inactivity).
- **Refresh token rotation race** (two parallel calls from claude.ai).
  Use a single atomic UPDATE that returns the row only if `revokedAt IS
  NULL`; the loser sees null and returns `invalid_grant`.
- **Connector still installed in claude.ai after user is removed from
  `ALLOWED_EMAILS`.** Bearer auth check should also re-validate the
  whitelist on every request — not just at authorize time. Cheap query
  against `usersSync.email`.
- **Tool returns a huge dataset.** Every history query caps at 5000 rows
  and returns a `truncated: true` flag so the model knows to narrow the
  range.

## What "done" looks like

1. `pnpm typecheck && pnpm lint && pnpm test` — green.
2. `pnpm test:e2e` — green (existing E2E session-seeding still works;
   MCP routes are additive).
3. Manual: add `https://intake-tracker.vercel.app/api/mcp` as a custom
   connector in claude.ai → Google sign-in flow completes → claude.ai
   lists 14 tools → `get_today_summary` returns sensible JSON.
4. Manual: revoke connector in claude.ai → next request returns 401.
5. Audit log shows every tool invocation with redacted args.

## Phased delivery on the current branch

| Phase | Scope | Tests |
|-------|-------|-------|
| 1 | Drizzle migration + token validation helper + read-only tool functions + MCP endpoint with **hardcoded test token** | unit tests on each tool function against a seeded test DB |
| 2 | OAuth metadata endpoints + DCR + authorize (with Google sign-in bounce) + token grant | integration tests on the full code-exchange flow |
| 3 | Refresh-token rotation + revocation + audit logging | integration tests on rotation race + 401 after revoke |
| 4 | End-to-end manual test with real claude.ai | screenshots in the PR |

Each phase is independently mergeable. Phase 1 alone is useful for Claude
Code / Claude Desktop validation; phases 2–4 are what unlock claude.ai web.

## Open questions

- ~~`mcp-handler` version pin~~ — resolved: on `mcp-handler` 2.x with
  `@modelcontextprotocol/server` 2.x (the v1 `@modelcontextprotocol/sdk` is
  no longer a dependency).
- Whether to namespace the OAuth metadata under `/api/mcp/.well-known/`
  (default) or surface it at the root `/.well-known/...` for stricter
  RFC 8414 compliance. Both work with claude.ai; the namespaced version
  is simpler. Default to namespaced; revisit if discovery breaks.
- Whether to gate Phase 4 behind a feature flag in production until the
  audit-log UI lands. Recommend: yes, env-var-gated (`MCP_CONNECTOR_ENABLED`).
