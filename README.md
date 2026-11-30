# StockLedger

A private, multi-tenant web app for sellers of in-game resources: track stock in
supplier-attributed lots, plan and post shipments with transport tax, attribute
sales to suppliers, and settle supplier payables. Built to later be sold to other
sellers — each gets a fully isolated workspace.

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Prisma 6 + SQLite locally (Postgres-ready; see below)
- Tailwind CSS 4, bcryptjs, zod, lucide-react

## Getting started

```bash
npm install
cp .env.example .env          # DATABASE_URL="file:./dev.db"
npm run db:migrate            # create/apply migrations + generate the client
npm run db:seed               # seed the owner + starter resources/levels
npm run dev                   # http://localhost:3000
```

Sign in with the seeded owner:

- Email: `owner@example.com`
- Password: `ledger123`

**Change the password in Settings → Security, or re-run the seed with a new owner before onboarding.**

The seed creates the owner and starter resources/levels only. To try the app with
sample suppliers, stock, and a posted shipment, use the dashboard's **Load demo
data** button on an empty workspace.

## Scripts

| Script                        | What it does                                                 |
| ----------------------------- | ------------------------------------------------------------ |
| `npm run dev`                 | Start the dev server (Turbopack)                             |
| `npm run build`               | Production build (runs TypeScript)                           |
| `npm run typecheck`           | `tsc --noEmit`                                               |
| `npm run check`               | Regression checks for money, packing, and references         |
| `npm run icons`               | Regenerate PNG app icons from `public/icon.svg`              |
| `npm run install-share`       | Share of active sessions launched as an installed app        |
| `npm run db:migrate`          | Create and apply a migration in development                  |
| `npm run db:deploy`           | Apply pending migrations in production                       |
| `npm run db:reset`            | Drop, re-migrate, and re-seed the database                   |
| `npm run db:push`             | Prototype-only schema sync — prefer `db:migrate`             |
| `npm run db:seed`             | Seed owner, resources, and trading post levels               |
| `npm run db:studio`           | Open Prisma Studio                                           |
| `npm run user:reset-password` | Generate a new password for an account (CLI)                 |
| `npm run user:set-plan`       | Set an account's plan locally for testing (CLI)              |
| `npm run user:set-status`     | Set subscription status locally to test read-only mode (CLI) |
| `npm run smoke`               | End-to-end smoke test (copy DB + test server; see below)     |

## Testing plans locally

Plans are account-level and the billing UI only handles paid upgrades, so use the CLI
to try the lower tiers (or seed a fresh database on a chosen tier):

```bash
npm run user:set-plan -- owner@example.com basic     # 1 workspace
npm run user:set-plan -- owner@example.com mid       # 3 workspaces
npm run user:set-plan -- owner@example.com premium   # 6 workspaces
```

It sets the account to `active` with no expiry and writes an audit entry. For a fresh
database on a specific tier:

```bash
SEED_PLAN=mid npm run db:reset
```

To simulate a lapsed subscription (read-only mode):

```bash
npm run user:set-plan -- owner@example.com mid
npm run user:set-status -- owner@example.com past_due
npm run user:set-status -- owner@example.com active   # restore write access
```

`SEED_PLAN` accepts `basic`, `mid`, or `premium` (default: `premium` locally, `basic`
in production). Start from a fresh database when moving down a tier — existing
workspaces aren't deleted automatically.

## Smoke test (production readiness)

The smoke test drives real server actions over HTTP against a **copy** of a database —
never run it against live data:

```bash
cp prisma/prod.db /tmp/opencode/smoke.db
DATABASE_URL="file:/tmp/opencode/smoke.db" PAYMONGO_WEBHOOK_SECRET=smoketest \
  npx next start -p 3002 &
SMOKE_BASE_URL=http://localhost:3002 DATABASE_URL="file:/tmp/opencode/smoke.db" \
  npm run smoke
```

It checks invite onboarding and tenant isolation, workspace limits and locking,
session fallback, signed webhook upgrades, switching, read-only mode and renewal,
backup export, and workspace deletion. It cleans up its own test records.

## Switching to Postgres

The schema uses only portable Prisma features. To move to Postgres:

1. In `prisma/schema.prisma`, change `provider = "sqlite"` to `provider = "postgresql"`.
2. Set `DATABASE_URL` in `.env` to your Postgres connection string.
3. Generate a fresh Postgres baseline — the committed migration SQL is
   SQLite-specific. Delete `prisma/migrations` and run
   `npx prisma migrate dev --name init`, then `npm run db:seed`.

No application code changes required.

## How the money works

- **Gross** = sum of quantity × unit price on the sale.
- **Tax** is calculated **per packed trip** from the trading post level table
  (cargo cap + tax rate). Packing is automatic: highest-value units first, no
  splitting of units, multiple trips when needed.
- **Net revenue** = gross − tax.
- **Supplier share** = a percentage of the **gross sale price** of the exact
  units they supplied, frozen at posting time. Units are consumed **FIFO** from
  supplier-attributed lots.
- **Profit** = net revenue − supplier shares.
- Money is stored as whole units (`BigInt`), never floats. Percentages use
  basis points (`bps`) with half-up rounding for tax and floor for supplier
  shares (so you never overpay a fraction).

## Correcting mistakes

Posted shipments are **immutable**. To correct one, void it from its detail
page — stock is restored, supplier credits are reversed, and the reversal is
recorded in the ledger. Then rebook a new shipment.

## Recovering access

If a password is lost, run this on the machine that hosts the app:

```bash
npm run user:reset-password -- owner@example.com
```

It generates a random password, signs out every session, and prints the new
password once. Sign in and change it in Settings → Security.

## Multi-tenancy

- The first user (seeded owner) is an **owner**. Owners can create invite links
  (no email sending — copy and share directly).
- Accepting an invite creates a **new, empty tenant** seeded with a copy of the
  inviter's resource list and trading post table. No sales, stock, suppliers or
  payments are copied.
- Tenants are fully isolated: every query is scoped by `tenantId`, and
  `requireSession` / `requireOwner` enforce access.
- Each invited seller becomes the owner of their own workspace and can in turn
  invite others.
- The **plan is account-level**: all workspaces owned by an account share the same
  tier. Basic allows 1 workspace, Mid allows 3, and Premium allows 6; purchased
  slots add on top. Upgrading or expiring applies to the whole account.
- Invited collaborators (manager/seller) keep the higher of their own plan and the
  workspace owner's plan, so joining a premium workspace never downgrades them.
- Owned workspaces beyond the account limit are locked (the oldest stay usable);
  owners can delete extras from Settings → Workspaces to get back under the limit.
- A lapsed paid subscription keeps its tier but makes the account read-only: data
  stays viewable, changes are blocked until renewal, and billing/auth still work.
  The free basic tier never locks.

## Productization notes

- Supplier share basis is stored as `shareBasis` (default `gross`) so the basis
  can be switched later without rewriting history.
- Audit log (`AuditLog`) records key mutations (sales, payments, inventory, settings, billing).
- Sign-in attempts are rate-limited per email and per IP to slow brute force. Set
  `TRUST_PROXY=1` when running behind a reverse proxy so the forwarded client IP
  is used; otherwise only per-email limits apply.
- `Resource`, `TradingPostLevel`, `Supplier`, etc. are all per-tenant.
- No customer checkout — sales are logged manually by the seller.
- Suppliers do not log in; they are records managed by the seller.

## Installed-app usage

The app is installable as a PWA: open it in Chrome on Android (or Safari on iOS)
and choose "Add to Home screen". It then runs fullscreen with its own icon, and
the service worker keeps a cached shell for offline loads.

The app also reports on load whether it was launched installed (`standalone`) or
in a browser tab, stored on `Session.displayMode`. After a few weeks of real use:

```bash
npm run install-share
```

A high standalone share means users already want the app form. A near-zero share
means the bottleneck is acquisition, not packaging. Only non-expired sessions are
counted, so this is a rolling 30-day view of how active users launch the app.

## Project layout

```
prisma/          schema + seed
src/app/         routes (Next.js App Router)
src/actions/     server actions (mutations)
src/lib/         db, money, calc, format, auth, audit, defaults
src/components/  UI primitives + shell
scripts/         generate-icons.mjs, install-share.ts, reset-password.ts
```
