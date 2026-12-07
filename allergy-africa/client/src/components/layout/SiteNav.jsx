import { useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { Avatar } from "@/components/common/Avatar.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { useUnreadNotifications } from "@/features/community/hooks.js";
import { cn } from "@/lib/utils.js";
import { NAV_LINKS } from "./navLinks.js";

const linkClass = ({ isActive }) => cn("rounded-full px-3 py-1.5 transition hover:bg-primary-foreground/10", isActive && "bg-primary-foreground/15 font-semibold");

/** Link to /notifications with the unread count. */
function NotificationBell({ onNavigate }) {
  const unread = useUnreadNotifications().data?.unread ?? 0;
  const label = unread ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <Link to="/notifications" onClick={onNavigate} aria-label={label} title={label} className="relative rounded-full px-3 py-1.5 hover:bg-primary-foreground/10">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="inline h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.7 21a2 2 0 0 1-3.4 0" />
      </svg>
      {unread > 0 && (
        <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 min-w-[1.25rem] rounded-full bg-accent px-1 text-center text-xs font-bold text-foreground">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}

function AccountActions({ onNavigate }) {
  const { user, status, logout, can } = useAuth();
  if (status === "loading") return <span className="px-3 py-1.5 text-sm opacity-75">…</span>;
  if (!user)
    return (
      <Link to="/login" onClick={onNavigate} className="rounded-full border border-primary-foreground/50 px-4 py-1.5 text-sm font-semibold hover:bg-primary-foreground/10">
        Sign in
      </Link>
    );
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      <NotificationBell onNavigate={onNavigate} />
      {["user:manage", "content:write", "translation:write", "vendor:verify", "vendor:verify_claims", "vendor:manage_any", "moderation:manage", "ai:view", "audit:view"].some(can) && (
        <Link to="/admin" onClick={onNavigate} className="rounded-full px-3 py-1.5 hover:bg-primary-foreground/10">
          Admin
        </Link>
      )}
      <Link to="/account" onClick={onNavigate} className="flex items-center gap-2 rounded-full py-1 pl-1 pr-3 hover:bg-primary-foreground/10" title={user.email}>
        <Avatar user={user} />
        <span className="max-w-[10rem] truncate">{user.displayName}</span>
        <span className="sr-only">: your account</span>
      </Link>
      <button type="button" onClick={() => { onNavigate?.(); logout(); }} className="rounded-full border border-primary-foreground/50 px-3 py-1.5 font-semibold hover:bg-primary-foreground/10">
        Sign out
      </button>
    </span>
  );
}

/** Responsive top navigation: inline links on wide screens, a disclosure menu on small screens. */
export function SiteNav() {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const location = useLocation();
  const buttonRef = useRef(null);

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-6">
      <div className="flex items-center justify-between gap-4">
        <Link to="/" className="font-display text-2xl">
          AllergyAfrica
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 text-sm lg:flex">
          {NAV_LINKS.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={linkClass}>
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden lg:block">
          <AccountActions />
        </div>
        <button
          ref={buttonRef}
          type="button"
          className="inline-flex min-h-10 items-center gap-2 rounded-full border border-primary-foreground/50 px-4 text-sm font-semibold hover:bg-primary-foreground/10 lg:hidden"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen((o) => !o)}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
          {open ? "Close" : "Menu"}
        </button>
      </div>
      <div id={menuId} hidden={!open} className="lg:hidden">
        <nav aria-label="Main (mobile)" className="mt-4 rounded-2xl bg-foreground/20 p-3 text-base shadow-lg">
          <div className="grid grid-cols-2 gap-1">
            {NAV_LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={(a) => cn(linkClass(a), "flex min-h-11 items-center px-4")}>
                {l.label}
              </NavLink>
            ))}
          </div>
          <div className="mt-2 border-t border-primary-foreground/20 px-3 pt-3">
            <AccountActions onNavigate={() => setOpen(false)} />
          </div>
        </nav>
      </div>
    </div>
  );
}
