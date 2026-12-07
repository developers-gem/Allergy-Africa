import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { Avatar } from "@/components/common/Avatar.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { ROLE_LABELS } from "@/features/account/roleLabels.js";
import { useRouteMeta } from "@/lib/seo.js";
import { cn } from "@/lib/utils.js";
import { ADMIN_NAV } from "./adminNav.js";

const item = ({ isActive }) => cn("block rounded-lg px-3 py-1.5 text-sm hover:bg-muted", isActive && "bg-foreground font-semibold text-background hover:bg-foreground");

/**
 * The administration shell at /admin: its own header and a sidebar of the sections this account can
 * use. Hiding a link is only a convenience; every API behind these pages checks the permission.
 */
export function AdminLayout() {
  const { user, can, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  useRouteMeta(location.pathname);
  const groups = ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || [i.permission].flat().some(can)) })).filter((g) => g.items.length);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a href="#admin-content" className="skip-link">Skip to content</a>
      <header className="pattern-band sticky top-0 z-20 text-primary-foreground">
        <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
          <button type="button" className="min-h-9 rounded-full border border-primary-foreground/50 px-3.5 text-sm font-semibold lg:hidden" aria-expanded={open} aria-controls="admin-sidebar" onClick={() => setOpen((o) => !o)}>
            {open ? "Close menu" : "Menu"}
          </button>
          <Link to="/admin" className="whitespace-nowrap font-display text-lg sm:text-2xl">
            AllergyAfrica <span className="hidden rounded-full bg-primary-foreground/15 px-2 py-0.5 align-middle font-sans text-xs font-semibold uppercase tracking-wider min-[420px]:inline">Admin</span>
          </Link>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <Link to="/" className="hidden underline-offset-4 hover:underline sm:inline">View site</Link>
            <span className="hidden items-center gap-2 md:flex">
              <Avatar user={user} size="sm" />
              <span>
                <span className="block font-semibold leading-tight">{user.displayName}</span>
                <span className="block text-xs opacity-80">{ROLE_LABELS[user.role] ?? user.role}</span>
              </span>
            </span>
            <button type="button" onClick={logout} className="min-h-9 whitespace-nowrap rounded-full border border-primary-foreground/50 px-3.5 font-semibold hover:bg-primary-foreground/10">Sign out</button>
          </div>
        </div>
      </header>
      <div className="flex flex-1">
        <nav
          id="admin-sidebar"
          aria-label="Administration"
          className={cn(
            "fixed inset-y-0 left-0 top-[57px] z-10 w-64 overflow-y-auto border-r bg-card px-3 py-4 transition-transform lg:sticky lg:top-[57px] lg:block lg:h-[calc(100vh-57px)] lg:translate-x-0",
            open ? "translate-x-0 shadow-xl" : "-translate-x-full",
          )}
        >
          {groups.map((g) => (
            <div key={g.label} className="mb-4">
              <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</p>
              <ul>
                {g.items.map((i) => (
                  <li key={i.to}>
                    <NavLink to={i.to} end={i.end} className={item}>{i.label}</NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        {open && <button type="button" aria-label="Close menu" className="fixed inset-0 top-[57px] z-0 bg-foreground/30 lg:hidden" onClick={() => setOpen(false)} />}
        <main id="admin-content" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 outline-none sm:px-8 sm:py-8">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
