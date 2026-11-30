"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  Bell,
  Boxes,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ScrollText,
  Settings,
  Truck,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { logoutAction } from "@/actions/auth";
import { switchWorkspaceAction } from "@/actions/workspaces";
import { cn } from "./ui";
import { initials } from "@/lib/format";
import { themeCssVars } from "@/lib/themes";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  ownerOnly?: boolean;
};

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/sales", label: "Sales", icon: Truck },
  { href: "/inventory", label: "Inventory", icon: Package },
  { href: "/suppliers", label: "Suppliers", icon: Users },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/import", label: "Import", icon: Package },
  { href: "/team", label: "Invite Sellers", icon: UserCog, ownerOnly: true },
  { href: "/audit", label: "Audit", icon: ScrollText, ownerOnly: true },
  { href: "/settings", label: "Settings", icon: Settings },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Brand({ tenantName }: { tenantName: string }) {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-accent/30 bg-accent/15 text-accent">
        <Boxes className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold tracking-tight text-ink">
          StockLedger
        </span>
        <span className="block truncate text-[11px] text-faint">{tenantName}</span>
      </span>
    </Link>
  );
}

export function Shell({
  tenantName,
  currency,
  userName,
  userEmail,
  role,
  theme,
  themeAccent,
  unreadNotifications = 0,
  workspaces = [],
  children,
}: {
  tenantName: string;
  currency: string;
  userName: string;
  userEmail: string;
  role: string;
  theme: string;
  themeAccent: string | null;
  unreadNotifications?: number;
  workspaces?: { id: string; name: string; role: string; active: boolean }[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const nav = NAV.filter((item) => !item.ownerOnly || role === "owner");
  const [menuOpen, setMenuOpen] = useState(false);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  // Close the mobile drawer on navigation.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMenuOpen(false);
  }, [pathname]);

  // Prevent background scroll while the drawer is open.
  useEffect(() => {
    if (menuOpen) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
    return undefined;
  }, [menuOpen]);

  // Close on Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [menuOpen]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    const vars = themeCssVars(theme as any, themeAccent);
    if (vars) {
      root.setAttribute("style", vars);
    } else {
      root.removeAttribute("style");
    }
    // color-scheme hint
    root.style.colorScheme = theme === "light" ? "light" : "dark";
  }, [theme, themeAccent]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[252px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface/50 px-3 py-5 lg:flex">
        <div className="px-2">
          <Brand tenantName={tenantName} />
          {workspaces.length > 1 ? (
            <div className="relative mt-2">
              <button
                type="button"
                onClick={() => setWorkspaceOpen((v) => !v)}
                className="flex w-full items-center justify-between rounded-md border border-line bg-surface-2/60 px-2.5 py-1.5 text-xs text-muted transition-colors hover:text-ink"
              >
                <span className="truncate">{tenantName}</span>
                <span className="text-[10px]">▾</span>
              </button>
              {workspaceOpen ? (
                <div className="absolute left-0 right-0 z-30 mt-1 rounded-lg border border-line bg-canvas p-1 shadow-lg">
                  {workspaces.map((w) => (
                    <form key={w.id} action={switchWorkspaceAction}>
                      <input type="hidden" name="tenantId" value={w.id} />
                      <button
                        type="submit"
                        className={cn(
                          "flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-xs transition-colors",
                          w.active
                            ? "bg-accent/10 font-medium text-accent"
                            : "text-muted hover:bg-surface-2/60 hover:text-ink",
                        )}
                      >
                        <span className="truncate">{w.name}</span>
                        {w.active ? <span className="text-[10px]">✓</span> : null}
                      </button>
                    </form>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <nav className="mt-7 flex-1 space-y-0.5">
          {nav.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                  active
                    ? "bg-accent/10 font-medium text-accent"
                    : "text-muted hover:bg-surface-2/60 hover:text-ink",
                )}
              >
                <Icon className={cn("size-4", active ? "text-accent" : "text-faint")} />
                {item.label}
                {item.href === "/notifications" && unreadNotifications > 0 ? (
                  <span className="ml-auto inline-flex min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[10px] font-semibold text-[#052a20]">
                    {unreadNotifications > 9 ? "9+" : unreadNotifications}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="mt-4 rounded-lg border border-line bg-surface-2/60 p-2.5">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line-strong bg-canvas text-[11px] font-semibold text-muted">
              {initials(userName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-ink">{userName}</p>
              <p className="truncate text-[10px] text-faint">{userEmail}</p>
            </div>
            <form action={logoutAction}>
              <button
                type="submit"
                title="Sign Out"
                className="grid size-7 place-items-center rounded-md text-faint transition-colors hover:bg-surface-2/60 hover:text-danger"
              >
                <LogOut className="size-3.5" />
              </button>
            </form>
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-[10px] text-faint">
            <span className="capitalize">{role}</span>
            <span>{currency}</span>
          </div>
        </div>
      </aside>

      <div className="flex min-h-dvh flex-col">
        <header className="sticky top-0 z-20 border-b border-line bg-canvas/90 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className="grid size-11 place-items-center rounded-md text-faint transition-colors hover:bg-surface-2/60 hover:text-ink"
                aria-label="Open Menu"
                aria-expanded={menuOpen}
              >
                <Menu className="size-5" />
              </button>
              <Brand tenantName={tenantName} />
            </div>
            <form action={logoutAction}>
              <button
                type="submit"
                className="grid size-11 place-items-center rounded-md text-faint hover:text-danger"
                title="Sign Out"
              >
                <LogOut className="size-4" />
              </button>
            </form>
          </div>
        </header>

        {/* Mobile drawer */}
        {menuOpen ? (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
            <div
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setMenuOpen(false)}
            />
            <aside className="absolute left-0 top-0 flex h-full w-72 flex-col border-r border-line bg-canvas px-3 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[env(safe-area-inset-bottom)] shadow-xl">
              <div className="flex items-center justify-between px-2">
                <Brand tenantName={tenantName} />
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="grid size-11 place-items-center rounded-md text-faint transition-colors hover:bg-surface-2/60 hover:text-ink"
                  aria-label="Close Menu"
                >
                  <X className="size-5" />
                </button>
              </div>

              <nav className="mt-7 flex-1 space-y-0.5 overflow-y-auto">
                {nav.map((item) => {
                  const active = isActive(pathname, item.href);
                  const Icon = item.icon;
                  const isSettings = item.href === "/settings";
                  const onSettings = pathname.startsWith("/settings");
                  return (
                    <div key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setMenuOpen(false)}
                        className={cn(
                          "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
                          active
                            ? "bg-accent/10 font-medium text-accent"
                            : "text-muted hover:bg-surface-2/60 hover:text-ink",
                        )}
                      >
                        <Icon className={cn("size-4", active ? "text-accent" : "text-faint")} />
                        {item.label}
                        {item.href === "/notifications" && unreadNotifications > 0 ? (
                          <span className="ml-auto inline-flex min-w-[18px] items-center justify-center rounded-full bg-accent px-1.5 text-[10px] font-semibold text-[#052a20]">
                            {unreadNotifications > 9 ? "9+" : unreadNotifications}
                          </span>
                        ) : null}
                      </Link>
                      {isSettings && onSettings ? (
                        <div className="ml-3 mt-0.5 space-y-0.5 border-l border-line pl-3">
                          {[
                            { id: "general", label: "General" },
                            { id: "templates", label: "Templates" },
                            { id: "workspaces", label: "Workspaces" },
                            { id: "catalog", label: "Catalog" },
                            { id: "security", label: "Security" },
                            { id: "danger", label: "Danger Zone" },
                          ].map((t) => {
                            const currentTab = searchParams.get("tab") ?? "general";
                            const activeTab = currentTab === t.id;
                            return (
                              <Link
                                key={t.id}
                                href={`/settings?tab=${t.id}`}
                                onClick={() => setMenuOpen(false)}
                                className={cn(
                                  "block rounded-md px-2.5 py-1.5 text-xs transition-colors",
                                  activeTab
                                    ? "bg-accent/10 font-medium text-accent"
                                    : "text-muted hover:bg-surface-2/60 hover:text-ink",
                                )}
                              >
                                {t.label}
                              </Link>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </nav>

              <div className="mt-4 rounded-lg border border-line bg-surface-2/60 p-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line-strong bg-canvas text-[11px] font-semibold text-muted">
                    {initials(userName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-ink">{userName}</p>
                    <p className="truncate text-[10px] text-faint">{userEmail}</p>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-line pt-2 text-[10px] text-faint">
                  <span className="capitalize">{role}</span>
                  <span>{currency}</span>
                </div>
              </div>
            </aside>
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-[1220px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
