"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";

// Captures Chrome/Edge's beforeinstallprompt and offers an in-page install
// button. Safari/iOS doesn't fire the event, so those users rely on the
// Share -> Add to Home Screen flow; we show a small hint for them instead.
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "rl:install-dismissed";

export function InstallHint() {
  const [promptEvent, setPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(display-mode: standalone)").matches) return;
    if (localStorage.getItem(DISMISS_KEY) === "1") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHidden(true);
      return;
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    // iOS Safari: no beforeinstallprompt. Detect and offer manual steps.
    const ua = navigator.userAgent;
    const isIos = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
    const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
    if (isIos && isSafari) setShowIosHint(true);

    const onInstalled = () => {
      setPromptEvent(null);
      setShowIosHint(false);
    };
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (hidden) return null;
  if (!promptEvent && !showIosHint) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setHidden(true);
  };

  const install = async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === "accepted") {
      setPromptEvent(null);
    } else {
      dismiss();
    }
  };

  return (
    <div
      role="complementary"
      className="fixed bottom-4 right-4 z-40 w-[min(92vw,22rem)] rounded-lg border border-line bg-surface/95 p-4 shadow-xl backdrop-blur"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">Install StockLedger</p>
          {showIosHint ? (
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Tap Share, then &ldquo;Add to Home Screen&rdquo; to install.
            </p>
          ) : (
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Add it to your home screen for faster access and an app-like
              experience.
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="text-xs text-faint hover:text-ink"
          aria-label="Dismiss"
        >
          ×
        </button>
      </div>
      {!showIosHint && promptEvent ? (
        <Button size="sm" className="mt-3 w-full" onClick={install}>
          Install App
        </Button>
      ) : null}
    </div>
  );
}
