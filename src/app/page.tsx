import Link from "next/link";
import { Boxes, ShieldCheck, TrendingUp, Users } from "lucide-react";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export const metadata = { title: "StockLedger" };

export default async function HomePage() {
  const session = await getSession();
  if (session) redirect("/dashboard");

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <section className="grain relative hidden flex-col justify-between border-r border-line bg-surface/40 p-12 lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg border border-accent/30 bg-accent/15 text-accent">
            <Boxes className="size-5" />
          </span>
          <span className="text-sm font-semibold tracking-tight">StockLedger</span>
        </div>

        <div className="max-w-md">
          <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight text-ink">
            Every unit.
            <br />
            Every tax.
            <br />
            <span className="text-accent">Every payout.</span>
          </h1>
          <p className="mt-5 text-sm leading-relaxed text-muted">
            A private ledger for in-game resource sellers. Pack sales into trips, see the transport
            tax before you send, and know exactly what each supplier is owed.
          </p>

          <ul className="mt-8 space-y-3 text-sm text-muted">
            <li className="flex items-start gap-3">
              <TrendingUp className="mt-0.5 size-4 shrink-0 text-accent" />
              Profit net of tax, per sale and per period.
            </li>
            <li className="flex items-start gap-3">
              <Users className="mt-0.5 size-4 shrink-0 text-accent" />
              Supplier balances backed by unit-level FIFO attribution.
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
              Every workspace is fully isolated. Your data stays yours.
            </li>
          </ul>
        </div>

        <p className="text-[11px] text-faint">
          Built for traders who would rather not reconcile a spreadsheet at 2am.
        </p>
      </section>

      <section className="flex flex-col items-center justify-center gap-8 px-5 py-12">
        <div className="flex w-full max-w-sm flex-col items-center gap-6 lg:hidden">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-lg border border-accent/30 bg-accent/15 text-accent">
              <Boxes className="size-5" />
            </span>
            <span className="text-sm font-semibold tracking-tight">StockLedger</span>
          </div>
          <h1 className="text-center text-3xl font-semibold leading-[1.1] tracking-tight text-ink">
            Every unit.
            <br />
            Every tax.
            <br />
            <span className="text-accent">Every payout.</span>
          </h1>
        </div>

        <div className="w-full max-w-sm rounded-2xl border border-line bg-surface/60 p-6 text-center">
          <h2 className="text-lg font-semibold tracking-tight">Sign In to Your Workspace</h2>
          <p className="mt-1 text-sm text-muted">
            Access is invite-only. Ask the workspace owner for an invite link if you need an
            account.
          </p>
          <Link
            href="/login"
            className="mt-5 inline-flex w-full items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-[#052a20] transition-colors hover:bg-accent/85"
          >
            Sign In
          </Link>
        </div>

        <ul className="w-full max-w-sm space-y-3 text-sm text-muted">
          <li className="flex items-start gap-3">
            <TrendingUp className="mt-0.5 size-4 shrink-0 text-accent" />
            Profit net of tax, per sale and per period.
          </li>
          <li className="flex items-start gap-3">
            <Users className="mt-0.5 size-4 shrink-0 text-accent" />
            Supplier balances backed by unit-level FIFO attribution.
          </li>
          <li className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
            Every workspace is fully isolated. Your data stays yours.
          </li>
        </ul>
      </section>
    </div>
  );
}
