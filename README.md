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

| Script | What it does |
|---|---|
| `npm run dev` | Start the dev server (Turbopack) |
| `npm run build` | Production build (runs TypeScript) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run check` | Regression checks for money, packing, and references |
| `npm run icons` | Regenerate PNG app icons from `public/icon.svg` |
| `npm run install-share` | Share of active sessions launched as an installed app |
| `npm run db:migrate` | Create and apply a migration in development |
| `npm run db:deploy` | Apply pending migrations in production |
| `npm run db:reset` | Drop, re-migrate, and re-seed the database |
| `npm run db:push` | Prototype-only schema sync — prefer `db:migrate` |
| `npm run db:seed` | Seed owner, resources, and trading post levels |
| `npm run db:studio` | Open Prisma Studio |
| `npm run user:reset-password` | Generate a new password for an account (CLI) |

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

## Productization notes

- Supplier share basis is stored as `shareBasis` (default `gross`) so the basis
  can be switched later without rewriting history.
- Audit log (`AuditLog`) records every mutation.
- Sign-in attempts are rate-limited per email and per IP to slow brute force.
- `Resource`, `TradingPostLevel`, `Supplier`, etc. are all per-tenant.
- No customer checkout — sales are logged manually by the seller.
- Suppliers do not log in; they are records managed by the seller.

## Android app (TWA)

The web app is installable as a PWA today. To ship it on Google Play it is wrapped
as a **Trusted Web Activity** (TWA): a thin Android shell that opens the live site
fullscreen, with no browser chrome. It is not an offline app — it needs the server.

Already in the repo:

| File | Purpose |
|---|---|
| `public/icon-192.png`, `public/icon-512.png` | Launcher / manifest icons (Play requires 512×512 PNG) |
| `public/icon-maskable-512.png` | Adaptive icon with the artwork inside the safe zone |
| `public/apple-touch-icon.png` | iOS home-screen icon |
| `scripts/generate-icons.mjs` | Rasterizes the icons from `public/icon.svg` (`npm run icons`) |
| `src/app/.well-known/assetlinks.json/route.ts` | Digital Asset Links, driven by env vars |
| `twa-manifest.json` | Bubblewrap build config — edit the `example.com` placeholders |

### Measuring demand first

The app reports on load whether it was launched installed (`standalone`) or in a
browser tab, stored on `Session.displayMode`. After a few weeks of real use:

```bash
npm run install-share
```

A high standalone share means users already want the app form, so a Play listing
helps them find it. A near-zero share means the bottleneck is acquisition, not
packaging — the $25 would not fix anything. Only non-expired sessions are counted,
so this is a rolling 30-day view of how active users actually launch the app.

### Before building

1. **Host the app on a public HTTPS domain.** TWA cannot point at `localhost`, and
   Android shows an address bar if the domain isn't verified.
2. **Edit `twa-manifest.json`**: replace every `example.com` with your domain and
   set `packageId` to your own reverse-domain ID. The committed `com.example.*`
   value is a placeholder — Google Play refuses to publish any package name under
   `com.example`, `com.android` or `android`, so it cannot ship by accident.
   Bump `appVersionCode` on each upload.
3. **Set the env vars** on the server (see `.env.example`):

   ```bash
   ANDROID_PACKAGE_NAME="com.yourbrand.stockledger"   # must equal packageId
   ANDROID_SHA256_CERT_FINGERPRINTS="AA:BB:…,CC:DD:…"
   ```

4. **Build the bundle:**

   ```bash
   npm install -g @bubblewrap/cli
   bubblewrap build          # first run downloads a JDK + Android SDK
   ```

   `bubblewrap init --manifest=https://your-domain/manifest.webmanifest` is the
   alternative if you'd rather generate `twa-manifest.json` from the live site.

### Fingerprints

Both keys must be listed, comma-separated:

- **Upload key** — what Bubblewrap signs with:
  `keytool -list -v -keystore android.keystore -alias android | grep SHA256`
- **Play App Signing key** — Play Console → Release → Setup → App signing.
  Google re-signs the bundle, so this is the fingerprint the device actually sees.

A wrong or missing fingerprint is the usual cause of "the app works but shows a
URL bar". Verify with
`https://your-domain/.well-known/assetlinks.json` — it returns `404` with an
explanation until `ANDROID_SHA256_CERT_FINGERPRINTS` is set.

The keystore and `android/` build output are gitignored. Back up the keystore;
losing it means you cannot publish updates under the same package name.

## Project layout

```
prisma/          schema + seed
src/app/         routes (Next.js App Router)
src/actions/     server actions (mutations)
src/lib/         db, money, calc, format, auth, audit, defaults
src/components/  UI primitives + shell
scripts/         check-calc.ts (regression checks), generate-icons.mjs
twa-manifest.json  Android (TWA) build config
```
