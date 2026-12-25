# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
pnpm dev              # Start dev server (localhost:3000)
pnpm build            # Production build
pnpm lint             # ESLint
pnpm test:e2e         # Playwright E2E tests (auto-starts dev server; seeds Neon Auth session via globalSetup)
npx playwright test e2e/intake-logs.spec.ts  # Run a single test file
```

Package manager is **pnpm** (enforced via `preinstall` hook; npm/yarn will fail).

## Architecture

**Health tracking PWA** built with Next.js 16 App Router (Turbopack). Offline-first, mobile-focused (max-w-lg container), single-user app.

### Data Layer (Client-Side)

All data lives in **IndexedDB via Dexie.js** (`src/lib/db.ts`), mirrored to Neon Postgres by the sync engine when cloud sync is on. The schema is at version 28 with migration logic for each version in `db.ts`.

**Tables:** intakeRecords, weightRecords, bloodPressureRecords, eatingRecords, urinationRecords, defecationRecords, substanceRecords, prescriptions, medicationPhases, phaseSchedules, inventoryItems, inventoryTransactions, doseLogs, titrationPlans, dailyNotes, auditLogs, userProfile, insightReports, userSettings, journalEntries.

When adding a new Dexie version, you must repeat all existing store definitions (Dexie requires the full schema each version).

### Database Migrations (Drizzle / Neon Postgres)

The sync engine mirrors every Dexie table to Neon Postgres. The server schema lives in `@intake/db/schema` (`packages/db/src/schema.ts`) and must stay field-for-field in parity with the Dexie record interfaces in `@intake/types/records` (`packages/types/src/records.ts`) — `apps/web/src/__tests__/schema-parity.test.ts` fails the build otherwise.

Workflow: edit `src/db/schema.ts`, run `pnpm db:generate` (emits a numbered SQL file + snapshot under `drizzle/`, and rewrites the client sync manifest `packages/db/src/sync-manifest.generated.ts`), commit the generated files. `pnpm db:migrate` applies them. **Never** run `drizzle-kit push`.

**Migration timestamp footgun.** drizzle's migrator applies a migration only when its journal `when` exceeds the highest `created_at` already recorded in the target database's `__drizzle_migrations` table. Migrations 0006–0011 carry **hand-edited future-dated `when` values** (up to `1780200000000` ≈ 2026-05-31) — a pre-existing wart (see commit `7935991`).

- **Until ≈ 2026-05-31:** a freshly generated migration gets a real `Date.now()` that sorts *below* those fakes, so the migrator silently skips it (while still printing "Migrations applied successfully"). Hand-bumping the new entry's `when` in `drizzle/meta/_journal.json` above the last entry may be unavoidable — do it only when necessary.
- **After ≈ 2026-05-31:** real generated timestamps exceed every deployed migration on their own. **Never hand-edit `_journal.json` again** — `drizzle-kit generate` is the only thing that should write `when`.

`src/__tests__/migration/drizzle-journal.test.ts` enforces both rules: `when` must strictly increase, and (once past the cutoff) no entry may be future-dated.

### Journal and field encryption

`journalEntries` (types in `@intake/types/records`, rules in `@intake/core/journal`, service `lib/journal-service.ts`, window `components/journal/`) is the one table whose text is encrypted at rest: `lib/server/field-vault.ts` encrypts its `words` and `finding` in `/api/sync/push` and decrypts them in `/api/sync/pull` (`ENCRYPTED_FIELDS`). Any new server code that reads `journal_entries` must decrypt with it, and a tombstone must keep no content (`BLANK_WHEN_DELETED`, `retireChanges`).

### Recordings (EKG files)

`packages/recordings` (`@intake/recordings`) opens EKG files of any common format in the browser and returns one shape; nothing is uploaded. The shared record view uses it (see Doctor access). A reader in `src/formats/` only lists channels and loads samples; time, gaps, marks and heart rate are shared. Real time comes only from `makeClock`. Read its `README.md` before changing it. After a change run `docs/prototypes/doctor-access/build.sh`, which rebuilds the mock-up's copy.

### Doctor access (Care)

The Care window (`components/care/`, `/api/care/*`) gives a doctor timed access to picked metrics and dates; the doctor reads them at `/shared` (`src/app/shared/`, `/api/shared/*`) without an account. Rules live in `lib/server/care/`, the wire types in `lib/care/contract.ts`, the metrics in `lib/care/metrics.ts`. Its five tables (`careContacts`, `shareGrants`, `shareLinks`, `shareSessions`, `shareLog`) are server-only: not in Dexie, not synced. `components/shared-record/` is the log and the lanes, used by the doctor's page and by the owner's preview.
A new field or metric reaches the doctor only through `lib/server/care/timeline.ts`; never pass notes or whole rows on. `docs/prototypes/doctor-access/README.md` is the spec, `SECURITY.md` the threat model.
The MCP tools for it (`lib/mcp/care-tools.ts`, work in `lib/mcp/care.ts`, scope `intake-tracker:care`) mirror the Care window: when an action is added to one, add it to the other.
Emails go through Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`); `CARE_MAIL_CAPTURE_FILE` writes them to a file in tests and never works on Vercel.

### Service Layer

Each data domain has a service file in `src/lib/` (e.g., `intake-service.ts`, `medication-service.ts`, `health-service.ts`) that handles CRUD operations against Dexie. Corresponding React Query hooks in `src/hooks/` (e.g., `use-intake-queries.ts`, `use-medication-queries.ts`) wrap service calls with cache invalidation.

### State Management

- **Zustand** (`src/stores/settings-store.ts`) — persisted to localStorage for user preferences (increments, limits, theme, day-start-hour, UI animation timing, etc.)
- **React Query** — async data fetching/caching for all Dexie operations
- **Neon Auth** (`@neondatabase/auth`) — cookie session, no React Context required

### Provider Stack

`src/app/providers.tsx` wraps: ErrorBoundary → QueryClientProvider → ThemeProvider → TimezoneGuard → children. Auth state is read on demand by `useAuth()` (Neon Auth client) and the server-side `withAuth()` middleware.

### Routes

There are two root layouts and no `app/layout.tsx`: `app/(app)/` holds the app's pages with all providers, `app/shared/` the doctor's pages with none of them. Put app pages in `(app)`.

- `/` — Main intake dashboard (water/salt tracking, health metrics)
- `/medications` — Prescription management with multi-step wizard
- `/journal` — Medical journal (a logbook of symptoms, signs and events, with a doctor's printout)
- `/history` — Analytics/charts (Recharts)
- `/care` — Doctor access
- `/shared`, `/shared/open`, `/shared/record` — What the doctor sees (own layout, no login)
- `/settings` — App configuration

### Shell and windows

`components/shell/app-chrome.tsx` wraps every page in the Ward Console shell: the sys-bar (app buttons, profile, Settings), Home (`home-page-body.tsx`, always mounted) and the bottom bar (Home, Windows on tiled screens, Hold to talk). On a phone, `quick-links.tsx` sits over the bottom bar on Home (jump to each module card) and `phone-swipe.tsx` swipes along the sys-bar order (Home, Medications, Journal, Metrics, History, Care, Profile).
Apps (Medications, Journal, Metrics, History, Care, Profile, Help) open as windows over Home: `stores/window-store.ts` (Zustand, sessionStorage) holds them, `window-layer.tsx`/`window-frame.tsx` render them, and `app-registry.tsx` maps each app to its body. On a phone one window fills the screen and is the only one open (opening another closes it, `keepOnly` in the store), and Back closes it; from 768px they tile, and Esc closes the focused one.
Desktop mode (`hooks/use-shell-mode.ts`: 1024px or more with a fine pointer; touch tablets keep tiling) has free windows: each `Win` keeps `x,y,w,h,z,min,max,snap` in the store, the rules (clamp to the area, per-app minimum size, cascade, snap, tidy) are pure functions in `lib/window-geometry.ts`, and `window-frame.tsx` drags by the title bar and resizes from 8 grips with pointer capture (arrows move, Shift+arrows resize, Ctrl/Alt+` cycles).
In desktop mode there is no Home column: the intake modules (Today, Liquids, Food, Blood Pressure, Weight, Urination, Defecation) are free windows too (`lib/desk-modules.ts` for their data and default arrangement, `stores/module-window-store.ts` for geometry in localStorage, `components/shell/module-registry.tsx` for each module's body, wrapped for a window by `components/shell/desk-modules.tsx`). A module is never closed, only minimised; they share the z-order with app windows but not browser history or the six-window limit.
`task-strip.tsx` in the sys-bar has Home, a button per open app window and Tidy. `desk-band.tsx` replaces the bottom bar with a 72px strip windows cannot enter (`--bbh` in `app/ward-desktop.css`): Report a bug on the left, the icons of minimised modules, Hold to talk on the right when signed in.
The routes above are deep links: `hooks/use-window-history.ts` opens the matching window (or the Settings sheet for `/settings`) and keeps browser Back in sync; the shell never renders those route pages' own content.

### API Routes (`src/app/api/`)

- `POST /api/ai/parse` — Sends food/drink descriptions to Anthropic Claude API for nutritional parsing
- `POST /api/ai/medicine-search` — AI-assisted medicine lookup
- `POST /api/ai/substance-lookup` — AI-powered beverage substance per-100ml lookup
- `GET /api/ai/status` — Health check for AI service

API routes handle server-side Claude API calls (key never exposed to client). PII is stripped before sending to external APIs.

### Auth

**Neon Auth** (`@neondatabase/auth`) for authentication (email/password + Google social via `/api/auth/callback/google`). Whitelist enforcement via `ALLOWED_EMAILS` env var checked in `src/lib/auth-middleware.ts`. E2E tests seed a session via `e2e/global-setup.ts` using `NEON_AUTH_TEST_EMAIL` / `NEON_AUTH_TEST_PASSWORD` and persist `playwright/.auth/user.json`. These two vars (and every other secret the e2e webServer needs) MUST be listed in `turbo.json`'s `globalEnv` — turbo runs in `strict` env mode, so any var not declared there is stripped from the task and never reaches `globalSetup` or the spawned Next server in CI (locally `playwright.config.ts`'s `loadEnvConfig()` masks this by repopulating from `.env.local`).

### UI

- **shadcn/ui** components in `src/components/ui/`
- **Tailwind CSS** with custom color tokens (water/salt themes in `tailwind.config.ts`)
- **IBM Plex Sans** and **IBM Plex Mono** (every number) via next/font
- Path alias: `@/*` → `src/*`

### Medication Data Model

Prescriptions → MedicationPhases (maintenance/titration) → PhaseSchedules (time + dosage per day-of-week). Separate InventoryItems track pill stock per prescription. DoseLogs record individual dose events.
