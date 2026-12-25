# Security Model

Security documentation for the Intake Tracker health PWA. This is a reference document describing implemented patterns, not aspirational goals.

## Overview

Health tracking PWA. User data lives client-side in IndexedDB and, when cloud sync is on, is mirrored to Neon Postgres per user. The security model prioritizes access control over encryption at rest, since IndexedDB does not support transparent encryption and the app relies on `useLiveQuery` reactivity which requires plaintext-queryable data.

## Access Control Model

### Neon Auth

- **Provider:** Neon Auth (email/password) backed by Neon Postgres
- **Whitelist enforcement:** `ALLOWED_EMAILS` env var checked server-side in `src/lib/auth-middleware.ts`
- **Session verification:** HttpOnly session cookie validated on every API request via `withAuth()` in `src/lib/auth-middleware.ts`
- **Client guard:** `src/components/auth-guard.tsx` wraps protected routes

### E2E Test Authentication

E2E tests use a seeded Neon Auth user (email + password) for automated authentication. Playwright's `globalSetup` (`e2e/global-setup.ts`) authenticates against Neon Auth, captures the session cookie, and persists `playwright/.auth/user.json` for all test projects to reuse.

## API Security

### Server-Side Keys

All API keys are server-side only. No secrets are exposed via `NEXT_PUBLIC_` environment variables.

- `ANTHROPIC_API_KEY` -- used in API routes only (`src/app/api/ai/_shared/claude-client.ts` shared by all AI routes)
- `NEON_AUTH_COOKIE_SECRET` -- used by Neon Auth to sign session cookies
- `NEON_AUTH_URL` -- Neon Auth service endpoint (proxied via `/api/auth/[...path]`)
- `DATABASE_URL` -- Neon Postgres connection string (Neon Auth user store + push notification tables)

### Auth Middleware

API routes use auth middleware from `src/lib/auth-middleware.ts` to validate the Neon Auth session cookie and check the email whitelist before processing requests.

### Doctor access

The owner can let a doctor without an account read a chosen part of the synced
data. Code: `src/lib/server/care/`, routes `/api/care/*` (owner, `withAuth`)
and `/api/shared/*` (doctor).

- **Three things to get in:** a link with 256 random bits after the `#` (never
  sent to the server by loading the page), the doctor's email with a code, and
  an emailed link that works once within 10 minutes. The page behind the
  emailed link needs a click, so a mail scanner cannot use it up.
- **Wrong tries:** ten in the life of a code, counted in Postgres and taken
  before the check, so parallel requests cannot get more. Then it locks until
  the owner sets a new code. A code that is easy to guess (`isWeakCode`) is
  never saved, whoever sends it. One email a minute, ten a day.
- **Session:** 3 hours, not extended, in a `__Host-` HttpOnly,
  `SameSite=Strict` cookie. It is not an app login: `withAuth` never accepts
  it. Every request re-reads the access (revoked, ended, locked, metrics,
  period), so a revoke works on the next one, and an open page asks once a
  minute.
- **A new code, a new email address and a revoke** start the access's next
  round. Emailed links and sessions carry the round their code was checked in
  and count only in that one, also when they were being made at that moment.
- **Two patients, one doctor:** a browser holds one session. The page names the
  session its record came from in every request, and gets nothing when the
  cookie belongs to another. Opening a second record ends the first.
- **What is sent:** `timeline.ts` builds each row from a fixed list of fields
  of the picked metrics in the picked period. Notes, AI input, device ids and
  skip reasons are never sent.
- **Stored:** link, emailed links and sessions as hashes, the code as a keyed
  hash; name, email, the owner's name, subject and note, and the link that can be copied again are encrypted with
  the field vault. The access log keeps no IP addresses. The daily clean-up
  removes used links and old sessions, and an access a year after it ended.
  Deleting the account, or turning cloud sync back to this device only,
  deletes all of it.
- **The doctor's pages** (`src/app/shared/`) have their own root layout with
  no service worker, no local database and no app providers; they are
  `noindex`, `no-referrer` and `no-store`. An EKG file the doctor opens is
  read in the browser and is never uploaded.
- **Two emails** go out through Resend (kept there 30 days, in the US). They
  hold no health data of their own.
  - *The invitation* (`invite.ts`), when access is given, given again or moved
    to a new address, and when the owner sends it again (one a minute, ten a
    day): the owner's name, subject and note as written (`patient_name`,
    `email_subject` and `note` in `share_grants`, encrypted in the database)
    and the link. It also has the code, unless the owner turns that off for an
    inbox others read too. What protects the record is then the inbox: whoever
    reads it can sign in, and a link or code that got out without it is of no
    use, because the one-time link only ever goes to that address. With the
    code left out, someone in the inbox still needs it, with its ten tries.
    The code is kept only as a hash, so it can be emailed only by the request
    that sets it, or when the owner gives it again (`isCodeOf`).
  - *The sign-in email*: the one-time link and the owner's name.
- **Claude can manage it** through the MCP connector (`src/lib/mcp/care.ts`),
  with a scope of its own, `intake-tracker:care`: a connection approved before
  that is refused until the owner approves it again. The tools call the same
  code as the Care window. Showing the journal to a doctor also needs the
  journal scope. A new code and the link go back to Claude, so they are in that
  chat. The audit row keeps no name, address, note, code or link. What the
  server cannot check is whether the address Claude found is the right one: a
  hostile email could suggest another. The tools tell Claude to show the
  address, metrics and dates and wait for a yes, and are marked as reaching
  outside. Neither is enforced here: whether the client asks first depends on
  its own settings, so the manual says to keep these tools on Ask.
- **Not covered:** someone with the link, the code and the doctor's inbox, and
  screenshots or printouts made while access was on.

### PII Sanitization

`sanitizeForAI()` in `src/lib/security.ts` strips emails, phone numbers, and SSN patterns from text before sending to the AI API. Input is also length-limited to 500 characters.

## Encryption Model

The app encrypts three things itself, all on the server with AES-256-GCM:
stored AI API keys (`src/lib/key-vault.ts`), the text of journal entries in
Neon, and the names, emails and links of doctor access (both
`src/lib/server/field-vault.ts`). Everything else relies on HTTPS in
transit and on the storage underneath at rest. There is no PIN-based
encryption, no encryption on the device and no encrypted backup format.

### Journal text at rest (field vault)

The sync push route encrypts the `words` and `finding` columns of
`journal_entries` before the write, and the pull route decrypts them before a
row leaves the server, so devices and the wire see plain text and Neon holds
only `f1:<iv>:<tag>:<ciphertext>` blobs.

- Key: HKDF-SHA256 from `API_KEY_ENCRYPTION_SECRET` with its own `info`
  label, so it never shares a key with the API-key vault.
- AAD: the user id, table, row id and field. A blob copied to another row,
  column or account fails to decrypt.
- Protects against: a leaked database or backup of Neon on its own.
- Does not protect against: the hosting platform or anything running with the
  server's environment, which holds the key and must decrypt to serve a pull.
  It is not end-to-end encryption; that would break the MCP connector and
  push reminders for the other tables.
- No rotation: rotating the secret makes stored journal text unreadable on the
  server (a device that already has the rows keeps them; a new device receives
  a placeholder). Re-encrypt before rotating.
- A missing secret: journal pushes are rejected for retry ("Server could not
  encrypt the record") rather than stored in plain text.

### Deleted journal entries

Deleting a journal entry blanks its words, title, places and rating on the
device (`retireChanges` in `src/lib/synced-write.ts`), and the push route
blanks them again for every journal tombstone it writes, on both the full-row
and the tombstone-stub paths. A deleted entry therefore keeps no content
anywhere. For sync the row keeps `id`, its timestamps, `deletedAt`, `kind`,
`timePrecision`, `source`, `deviceId` and `timezone`. A backup exported before
the deletion still holds the entry; importing it restores it. Other tables
still soft-delete and keep their content until the account is deleted.

### Backups

`src/lib/backup-service.ts` exports and imports **plain JSON** backups. A
backup file holds the user's health and medication records in clear text;
keep it somewhere only the user can read. `importBackup(file)` refuses a file
marked `encrypted: true` (a format from an earlier, never-exposed code path)
with a clear error instead of importing it.

The earlier `exportEncryptedBackup` / `importEncryptedBackup` functions and
their AES-GCM/PBKDF2 helpers (`src/lib/crypto.ts`) were removed: nothing in
the UI ever called them.

### In transit

Sync (`/api/sync/*`) and every other API call run over HTTPS. In cloud-sync
mode the records are also stored server-side in Neon Postgres; apart from
journal text (above), the app adds no encryption of its own there.

## Data at Rest

- **IndexedDB is NOT encrypted.** All record data is stored in plaintext in the browser's IndexedDB. This is a deliberate tradeoff: `useLiveQuery` requires direct IndexedDB queries, which are incompatible with transparent encryption.
- **Access control is the primary protection.** Neon Auth prevents unauthorized access to the app.
- **No field-level encryption on the device.** No record field is encrypted in IndexedDB, journal entries included.
- **Neon**: journal text is ciphertext (see Encryption Model); every other synced column is plain, protected by Neon's disk encryption and access control.

## Content Security Policy

Defined in `next.config.js` and applied to all routes via response headers:

| Directive | Value | Reason |
|-----------|-------|--------|
| `default-src` | `'self'` | Restrict all resources to same origin |
| `script-src` | `'self' 'unsafe-eval' 'unsafe-inline'` | Required for Next.js |
| `style-src` | `'self' 'unsafe-inline'` | Required for Tailwind CSS |
| `img-src` | `'self' data: blob:` | App-generated images |
| `font-src` | `'self' data:` | Outfit font via next/font |
| `connect-src` | `'self' https://api.anthropic.com https://*.neon.tech` | Anthropic Claude API + Neon Auth |
| `frame-src` | `'self'` | No third-party iframes |
| `frame-ancestors` | `'none'` | Prevent embedding (clickjacking) |

Additional headers: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(self), geolocation=()`.

## Sync Readiness (NeonDB/Postgres)

The auth patterns are designed for future server-side sync:

- **Cookie session verification:** Already implemented server-side via Neon Auth, ready for API-based sync endpoints
- **No Dexie Cloud dependency:** The app uses plain Dexie.js, not Dexie Cloud, so sync can be implemented via any backend
- **Schema has realmId fields:** Database records include `realmId` for future multi-tenant partitioning when server-side sync is added
- **Device tracking:** Records include `deviceId` for conflict resolution across devices

## Environment Variables

| Variable | Secret | Location | Purpose |
|----------|--------|----------|---------|
| `NEON_AUTH_COOKIE_SECRET` | **Secret** | Server only | Neon Auth session cookie signing (≥32 chars) |
| `NEON_AUTH_URL` | Safe | Server only | Neon Auth service endpoint (proxied via `/api/auth/[...path]`) |
| `DATABASE_URL` | **Secret** | Server only | Neon Postgres connection (Neon Auth + push tables) |
| `ANTHROPIC_API_KEY` | **Secret** | Server only | AI parse/search/enrich API |
| `API_KEY_ENCRYPTION_SECRET` | **Secret** | Server only | Key vault, field vault and the hash of doctors' codes |
| `RESEND_API_KEY` | **Secret** | Server only | Sends the two emails of doctor access |
| `RESEND_FROM_EMAIL` | Safe | Server only | Sender of that email |
| `ALLOWED_EMAILS` | Safe | Server only | Email whitelist for auth |
| `NEXT_PUBLIC_APP_VERSION` | Safe | Client | Display version (from package.json) |
| `NEXT_PUBLIC_GIT_SHA` | Safe | Client | Display git SHA |
| `NEXT_PUBLIC_VERCEL_ENV` | Safe | Client + Server | Environment detection |
| `VERCEL_GIT_COMMIT_SHA` | Safe | Server (Vercel) | Git SHA source |
| `VERCEL_ENV` | Safe | Server (Vercel) | Environment detection (production/preview/development) |
