"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button } from "@/components/ui";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  useEffect(() => {
    // Surface to the console for debugging; never swallow silently.
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col items-center justify-center gap-4 px-4 py-12 text-center">
      <div className="grid size-12 place-items-center rounded-xl border border-danger/30 bg-danger/10 text-danger">
        <span className="text-xl" aria-hidden="true">
          !
        </span>
      </div>
      <h2 className="text-lg font-semibold tracking-tight text-ink">
        Something went wrong
      </h2>
      <p className="text-sm leading-relaxed text-muted">
        The page hit an unexpected error. Your data is safe on the server — try
        again, or reload.
      </p>
      {error.digest ? (
        <p className="font-mono text-[10px] text-faint">ref: {error.digest}</p>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" onClick={reset}>
          Try Again
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => router.push("/dashboard")}
        >
          Go to dashboard
        </Button>
      </div>
    </div>
  );
}
