import Link from "next/link";
import { buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col items-center justify-center gap-4 px-4 py-12 text-center">
      <p className="text-5xl font-semibold tracking-tight text-faint">404</p>
      <h2 className="text-lg font-semibold tracking-tight text-ink">
        Page not found
      </h2>
      <p className="text-sm leading-relaxed text-muted">
        That route does not exist. Head back to the dashboard or sign in.
      </p>
      <div className="flex gap-2">
        <Link href="/dashboard" className={buttonClass("primary", "md")}>
          Dashboard
        </Link>
        <Link href="/login" className={buttonClass("ghost", "md")}>
          Sign In
        </Link>
      </div>
    </div>
  );
}
