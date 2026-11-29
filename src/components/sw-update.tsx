"use client";

import { useEffect, useState } from "react";

// Registers the service worker and surfaces a reload prompt when a new version
// ships. Mounted once in the root layout. Telemetry-only: never throws.
export function SwUpdate() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    const register = async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");

        const promptIfWaiting = () => {
          if (reg.waiting && navigator.serviceWorker.controller) setShow(true);
        };
        promptIfWaiting();

        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              setShow(true);
            }
          });
        });

        // Re-check on focus so a tab left open picks up a deploy.
        const onFocus = () => {
          reg.update().catch(() => {});
        };
        window.addEventListener("focus", onFocus);
        return () => window.removeEventListener("focus", onFocus);
      } catch {
        // Registration failed (e.g. insecure context); ignore.
      }
    };

    if (document.readyState === "complete") {
      void register();
    } else {
      window.addEventListener("load", () => void register(), { once: true });
    }
  }, []);

  if (!show) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-50 w-[min(92vw,24rem)] -translate-x-1/2 rounded-lg border border-line bg-surface/95 px-4 py-3 shadow-xl backdrop-blur"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-ink">A new version is available.</span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-[#052a20] hover:bg-accent/85"
          >
            Reload
          </button>
          <button
            type="button"
            onClick={() => setShow(false)}
            className="rounded-md px-2 py-1.5 text-xs text-muted hover:text-ink"
            aria-label="Dismiss"
          >
            Later
          </button>
        </div>
      </div>
    </div>
  );
}
