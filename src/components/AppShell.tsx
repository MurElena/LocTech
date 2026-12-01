"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useSessionUserId } from "@/lib/session";
import { useStore } from "@/lib/store";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/projects", label: "Projects" },
  { href: "/clients", label: "Clients" },
  { href: "/linguists", label: "Linguists" },
];

const BILLING = [
  { href: "/invoicing", label: "Invoicing" },
  { href: "/billing/payments", label: "Payments" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { ready, reset } = useStore();
  const userId = useSessionUserId();

  useEffect(() => {
    if (userId === undefined) return;
    if (!userId && pathname !== "/signin") router.replace("/signin");
    if (userId && pathname === "/signin") router.replace("/");
  }, [userId, pathname, router]);

  if (userId === undefined || (!userId && pathname !== "/signin") || (userId && pathname === "/signin")) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--ink-soft)]">Loading…</p>
      </div>
    );
  }

  if (pathname === "/signin") {
    return <>{children}</>;
  }

  return (
    <div className="app-shell">
      <aside className="no-print flex min-h-screen flex-col border-r border-[var(--line)] bg-[color-mix(in_oklab,var(--surface)_88%,transparent)] px-5 py-6 backdrop-blur-md min-[901px]:sticky min-[901px]:top-0 min-[901px]:h-screen min-[901px]:overflow-y-auto max-[900px]:min-h-0 max-[900px]:border-r-0 max-[900px]:border-b">
        <div className="mb-8">
          <Link href="/" className="brand-mark text-[1.85rem] leading-none text-[var(--ink)]">
            LocTech
          </Link>
          <p className="mt-2 text-sm text-[var(--ink-soft)]">
            Linguistic project ops
          </p>
        </div>

        <nav className="flex flex-col gap-1 max-[900px]:flex-row max-[900px]:flex-wrap">
          {NAV.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-xl px-3 py-2.5 text-sm transition-colors ${
                  active
                    ? "bg-[var(--accent)] font-semibold !text-white"
                    : "text-[var(--ink-soft)] hover:bg-[var(--accent-soft)] hover:text-[var(--ink)]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <BillingNav pathname={pathname} />
          <NavLink href="/dashboards" label="Dashboards" pathname={pathname} />
        </nav>

        <div className="mt-6 hidden text-xs text-[var(--ink-soft)] min-[901px]:block">
          <p className="mb-2">Demo data stored in this browser.</p>
          <button
            type="button"
            onClick={() => {
              if (confirm("Reset all data to the demo seed?")) reset();
            }}
            className="underline underline-offset-2 hover:text-[var(--ink)]"
          >
            Reset demo data
          </button>
        </div>

        <div className="mt-6 flex justify-center min-[901px]:mt-auto min-[901px]:pt-8">
          <AccountButton />
        </div>
      </aside>

      <div className="min-w-0">
        <header className="no-print flex items-center justify-between gap-4 border-b border-[var(--line)] px-5 py-4 sm:px-8">
          <div className="flex items-center gap-2 text-sm text-[var(--ink-soft)]">
            <span className="live-dot" aria-hidden />
            {ready ? "Workspace synced locally" : "Loading workspace…"}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/projects/new"
              className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-sm font-semibold !text-white transition hover:bg-[var(--accent-2)] hover:!text-white"
            >
              New project
            </Link>
            <Link
              href="/clients/new"
              className="rounded-xl border border-[var(--line)] bg-white px-3.5 py-2 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              New client
            </Link>
            <Link
              href="/linguists/new"
              className="rounded-xl border border-[var(--line)] bg-white px-3.5 py-2 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              New linguist
            </Link>
          </div>
        </header>
        <main className="px-5 py-6 sm:px-8 sm:py-8">{children}</main>
      </div>
    </div>
  );
}

function NavLink({
  href,
  label,
  pathname,
}: {
  href: string;
  label: string;
  pathname: string;
}) {
  const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
  return (
    <Link
      href={href}
      className={`rounded-xl px-3 py-2.5 text-sm transition-colors ${
        active
          ? "bg-[var(--accent)] font-semibold !text-white"
          : "text-[var(--ink-soft)] hover:bg-[var(--accent-soft)] hover:text-[var(--ink)]"
      }`}
    >
      {label}
    </Link>
  );
}

function AccountButton() {
  const { data } = useStore();
  const userId = useSessionUserId();
  const user = data.account?.users.find(
    (item) => item.id === userId && item.active,
  );
  const initials = user
    ? `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase()
    : "";

  return (
    <Link
      href={user ? "/account" : "/signin"}
      aria-label={user ? `${user.firstName} ${user.lastName}` : "Sign in"}
      title={user ? `${user.firstName} ${user.lastName}` : "Sign in"}
      className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold !text-white ${
        user ? "bg-[var(--accent)]" : "bg-[var(--ink-soft)]"
      }`}
    >
      {initials || "·"}
    </Link>
  );
}

function BillingNav({ pathname }: { pathname: string }) {
  const sectionActive =
    pathname.startsWith("/invoicing") || pathname.startsWith("/billing");
  const [open, setOpen] = useState(sectionActive);

  useEffect(() => {
    if (sectionActive) setOpen(true);
  }, [sectionActive]);

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
          sectionActive
            ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
            : "text-[var(--ink-soft)] hover:bg-[var(--accent-soft)] hover:text-[var(--ink)]"
        }`}
      >
        Billing
        <span aria-hidden>{open ? "▾" : "▸"}</span>
      </button>
      {open ? (
        <div className="ml-2 flex flex-col gap-1 border-l border-[var(--line)] pl-2">
          {BILLING.map((item) => (
            <NavLink
              key={item.href}
              href={item.href}
              label={item.label}
              pathname={pathname}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
