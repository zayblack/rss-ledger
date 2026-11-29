"use client";

import { useEffect } from "react";

// Reports how the app was launched, so we can measure how many people actually
// install it to their home screen. Mounted once in the app shell, so this fires
// once per full page load (client-side navigation keeps the layout mounted).
function currentDisplayMode(): string {
  if (window.matchMedia("(display-mode: standalone)").matches) return "standalone";
  if (window.matchMedia("(display-mode: fullscreen)").matches) return "fullscreen";
  if (window.matchMedia("(display-mode: minimal-ui)").matches) return "minimal-ui";

  // iOS Safari predates the display-mode media query for home-screen launches.
  if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return "standalone";

  return "browser";
}

export function DisplayModeReporter() {
  useEffect(() => {
    void fetch("/api/display-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: currentDisplayMode() }),
      keepalive: true,
    }).catch(() => {
      // Telemetry must never break the page.
    });
  }, []);

  return null;
}
