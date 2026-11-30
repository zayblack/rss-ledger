# Changelog

All notable changes to **StockLedger** (originally "Resource Ledger") are documented here.

The project is a private, multi-tenant Next.js app for sellers of in-game resources:
stock in supplier-attributed lots, sales planning/posting with transport tax, supplier
revenue attribution, and payables settlement. Stack: Next.js 16 (App Router), React 19,
TypeScript, Prisma 6 + SQLite (Postgres-ready), Tailwind CSS 4, Vitest.

Entries are grouped by theme and ordered chronologically within each section. Dates
refer to commit dates (2026).

---

## Foundation

### 2026-11-24 — Initial release ("Resource Ledger")

- Full app scaffold: email/password auth, session management, invite links, team roles.
- Inventory: supplier deliveries and supplier-attributed lots.
- "Shipments" (later renamed to sales): draft/post/void lifecycle, planner, detail views.
- Suppliers: records, share basis, ledger entries and payments.
- Settings, dashboard, UI primitives, and core libs (money, calc, format, audit, defaults).
- Prisma schema, seed script, and regression-check scripts.

---

## Security & correctness

### 2026-11-26 — Password change and collision-safe references

- Added a password change flow in Settings → Security.
- Reworked shipment references to be collision-safe.

### 2026-11-26 — Login hardening and account recovery

- Rate-limited sign-in attempts per email and per IP (`LoginAttempt`), with `TRUST_PROXY` support.
- Added a reference helper and a `user:reset-password` CLI (signs out all sessions).
- Added the invite "owner" role.

### 2026-11-27 — Terminology: shipment → sale

- Renamed "shipment" to "sale" throughout the app: schema, migrations, actions, pages and scripts.

### 2026-11-29 — BigInt fixes and automated tests

- Fixed BigInt conversions across sales, inventory and adjustments actions.
- Added Vitest tests for calc, money and references; introduced `vitest.config.mjs`.
- Added a `/api/health` endpoint.

### 2026-11-30 — Hardening pass

- Backup restore, payment fixes and idempotent billing webhook processing (`BillingEvent`).
- Security fixes, ESLint + Prettier config, CI workflow (`.github/workflows/ci.yml`).
- Removed obsolete verification scripts; added `src/lib/backup.ts` and backup/entitlement tests.

---

## Billing & entitlements

### 2026-11-27 — Phase 1: tiered plans

- Added `basic` / `mid` / `premium` tiers, subscription status tracking and usage counters.
- Added the billing page and `lib/entitlements.ts`; gated actions by plan.

### 2026-11-27 — Phase 2a: PayMongo checkout

- Added PayMongo checkout, webhook handling and upgrade buttons.
- Added billing env vars and `lib/billing.ts`.

### 2026-11-30 — Per-sale share payments

- Added per-sale "mark share as paid" (RoK-gated) with a new migration and schema flag.
- Wired paid status on the sale detail page to derive from payments (including voids).

---

## Phase 3 — feature expansion (2026-11-28)

- Notifications with an unread badge and in-app notification page.
- Theme system (light/dark/custom accent) and theme-aware hover colors.
- Inventory adjustments and stock-correction flows.
- CSV import and an import page.
- Reports with filters and CSV export.
- Audit log page.
- Mobile navigation improvements.
- Docker packaging (`Dockerfile`, `docker-compose.yml`, entrypoint).
- Workspace templates (starter setups for mid/premium plans).

---

## Multi-tenancy & workspaces

### 2026-11-28 — Public landing page

- Added a public landing page and moved the dashboard to `/dashboard`.

### 2026-11-29 — Multiple workspaces and settings tabs

- Added multi-workspace support with a per-session active workspace.
- Reorganized settings into tabs and added workspace creation/selection.
- Fixed workspace switching to use the session id.
- Wrapped settings tabs and exposed settings sub-tabs in the mobile drawer.
- Added workspace reset (idempotent seed) and a system-supplier backfill script.

---

## PWA, mobile & UI polish (2026-11-28 → 2026-11-29)

- Android TWA packaging (icons, assetlinks route, bubblewrap config); later removed as unused scaffolding.
- Track whether sessions launch as installed apps (`displayMode`) plus the `install-share` CLI.
- Network-first service worker with offline fallback; stopped caching server data.
- Dark OS chrome, safe-area insets, 44px tap targets.
- Manifest shortcuts, screenshots and shortcut icons; `display_override` for desktop window controls.
- iOS splash screens for common devices (`splash` / `icons:all` scripts).
- Service-worker update prompt and in-app install hint.
- Error boundary, 404 page, route loading skeleton, and AA-contrast fix for faint text.
- Fixed a manifest JSON bug caused by literal `\n` characters.
- Renamed the app: "Resource Ledger" → "Stocks Ledger" → **StockLedger**.

---

## Data, reporting & display

### 2026-11-30 — Number formats, exports, backup and report filters

- Per-workspace number format (`full` / `compact`, e.g. 2M, 470K) with compact money + tooltip.
- CSV exports across inventory, sales and suppliers.
- JSON backup endpoint and restore support.
- Report filters and an improved notifications page.

---

## Unreleased

### Account-level plans (2026-11-30)

- Plan and subscription fields moved from `Tenant` to `User`: every workspace owned by an
  account now shares one tier. Mid accounts get 3 mid workspaces; premium accounts get 6
  premium workspaces (existing workspaces backfilled by migration).
- New workspaces inherit the account plan instead of always being created as `basic`.
- Upgrade webhook and expiry now apply to the account; checkout metadata carries `userId`
  (with an owner fallback for older checkouts).
- Invited collaborators keep the higher of their own plan and the workspace owner's plan.
- Settings and billing pages now present one account-level plan; added tests for workspace
  limits, plan precedence and expiry.

### RoK template improvements (2026-11-30)

- RoK now uses the full 1–20 trading-post ladder from the starter table, including
  level 17 (2,000,000 cap / 470,000 tax), with a note on every level.
- Applying any template now sets resource `sortOrder` and copies level notes.
- RoK description documents compact numbers, per-sale share payments and sample prices.

### Landing page copy (2026-11-30)

- Landing headline is now "Every Unit. Every Payout. Every Transaction." on desktop and
  mobile; the long caption is simplified to "A ledger for sellers."

### Production readiness (2026-11-30)

- Formatted the whole repository so the CI `format:check` gate passes.
- Persist the primary-workspace fallback into the session when the active workspace is locked.
- Billing shows `expired` status when a plan is read-only due to a past expiry.
- Added a guard-drift test over server actions and an HTTP smoke test that exercises
  invites, locking, webhook upgrades, switching, read-only/renewal, backup and deletion.
- README documents how to run the smoke test on a copy of the database.

### Subscription test CLI (2026-11-30)

- Added `npm run user:set-status -- <email> <active|past_due|canceled|expired>` for
  toggling read-only mode locally, documented alongside `user:set-plan`.

### Workspace limits and lapsed-subscription read-only mode (2026-11-30)

- Workspaces beyond the account limit are locked: the oldest owned workspaces stay usable,
  locked ones show an upgrade hint and cannot be switched to. Collaborators are unaffected.
- Added a delete-workspace action (owner-only, `DELETE` confirmation, cannot remove the last
  workspace) so accounts can get back under their limit without upgrading.
- A lapsed paid subscription (`past_due`, `canceled`, `expired` or past expiry) keeps its tier
  but makes the account read-only: pages remain viewable, all mutations are blocked, and a
  renewal banner links to billing. Basic accounts never lock. Billing and auth stay usable.

### UI copy: title case for short labels (2026-11-30)

- Page/card titles, field and table labels, buttons, badges, nav items and stats now use
  standard title case (e.g. "Billing & Plan", "How the Money Works"). Sentences, hints,
  descriptions and messages keep normal sentence case.

### Local plan testing (2026-11-30)

- Added `npm run user:set-plan -- <email> <basic|mid|premium>` for switching tiers
  locally without billing, and documented `SEED_PLAN` in `.env.example` and README.

### Docker deployment hardening (2026-11-30)

- `Dockerfile`: create `/app/data` with correct ownership for the SQLite database.
- `docker-compose.yml`: container name, configurable host port, `env_file`, `NODE_ENV`,
  DB path moved to `/app/data/dev.db`, named `data` volume, `restart: unless-stopped`,
  and a healthcheck against `/api/health`.
- `docker-entrypoint.sh`: run an idempotent seed at startup so a fresh container is ready to use.
- `package.json` / `package-lock.json`: move `tsx` to runtime dependencies (needed at container startup).

---

## Reference: commit index

| Commit    | Date       | Summary                                                                                 |
| --------- | ---------- | --------------------------------------------------------------------------------------- |
| `7b2908d` | 2026-11-24 | Initial commit: Resource Ledger seller app                                              |
| `2ca6615` | 2026-11-26 | Password change flow and collision-safe shipment references                             |
| `db23fed` | 2026-11-26 | Login rate limiting, reference helper, password reset CLI, invite owner role            |
| `f67cb68` | 2026-11-27 | Rename shipment to sale throughout the app                                              |
| `c6553ed` | 2026-11-27 | Phase 1: tiered entitlements + billing page                                             |
| `fdfb58c` | 2026-11-27 | Phase 2a: PayMongo checkout + webhook + upgrade buttons                                 |
| `be5bf15` | 2026-11-28 | Phase 3: notifications, themes, adjustments, import, reports, audit, mobile nav, docker |
| `8bc8e64` | 2026-11-28 | Rename app to Stocks Ledger                                                             |
| `cc2f982` | 2026-11-28 | Rename app to StockLedger                                                               |
| `6f78ab8` | 2026-11-28 | Theme-aware button and surface hover colors                                             |
| `cc3d4b6` | 2026-11-28 | Public landing page; dashboard moved to /dashboard                                      |
| `6c62369` | 2026-11-28 | Workspace templates (mid/premium starter setups)                                        |
| `9dd0599` | 2026-11-29 | Unread badge, backfill script, network-first SW, reset workspace                        |
| `ac72bd9` | 2026-11-29 | Android (TWA) packaging: icons, assetlinks route, bubblewrap config                     |
| `5b8595d` | 2026-11-29 | Track whether sessions launch as an installed app                                       |
| `f14787d` | 2026-11-29 | Remove unused TWA scaffolding                                                           |
| `898c284` | 2026-11-29 | Multi-workspace support + settings tabs                                                 |
| `22ba00e` | 2026-11-29 | Fix workspace switching (use session id)                                                |
| `cd8464e` | 2026-11-29 | Wrap settings tabs; settings sub-tabs in mobile drawer                                  |
| `f18ab58` | 2026-11-29 | Stop caching server data; add offline fallback                                          |
| `5c1da7e` | 2026-11-29 | Dark OS chrome, safe-area insets, 44px tap targets                                      |
| `21354e1` | 2026-11-29 | Manifest shortcuts, screenshots, shortcut icons                                         |
| `67cfb90` | 2026-11-29 | AA contrast fix; route loading skeleton                                                 |
| `9a01096` | 2026-11-29 | Error boundary and 404 page                                                             |
| `5e54fc2` | 2026-11-29 | iOS splash screens for common devices                                                   |
| `8450e1c` | 2026-11-29 | Service worker update prompt                                                            |
| `3bd87e9` | 2026-11-29 | In-app install hint                                                                     |
| `7c257d5` | 2026-11-29 | `display_override` for desktop window controls                                          |
| `7405b90` | 2026-11-29 | Add splash and `icons:all` npm scripts                                                  |
| `0dfbd4d` | 2026-11-29 | Fix manifest JSON (literal backslash-n)                                                 |
| `b85539f` | 2026-11-29 | Fix BigInt conversions, add tests, health endpoint, PWA polish                          |
| `3fb0fbd` | 2026-11-30 | Number format, CSV exports, JSON backup, report filters, compact money                  |
| `4879d03` | 2026-11-30 | Per-sale mark-share-paid (RoK-gated)                                                    |
| `b4e4ad9` | 2026-11-30 | Harden: backup restore, payments, billing webhook, security, CI                         |
