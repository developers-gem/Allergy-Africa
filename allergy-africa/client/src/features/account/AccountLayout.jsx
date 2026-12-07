import { NavLink, Outlet } from "react-router";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { cn } from "@/lib/utils.js";
import { VerifyEmailNotice } from "./VerifyEmailNotice.jsx";

const GROUPS = [
  {
    label: "Your dashboard",
    tabs: [
      { to: "/account", label: "Overview", end: true },
      { to: "/account/profile", label: "Profile" },
      { to: "/account/allergies", label: "Allergy profile" },
      { to: "/account/saved", label: "Saved" },
      { to: "/account/ai-history", label: "AI checks" },
      { to: "/account/community", label: "Community" },
      { to: "/account/notifications", label: "Notifications" },
    ],
  },
  {
    label: "Account settings",
    tabs: [
      { to: "/account/security", label: "Password & email" },
      { to: "/account/sessions", label: "Devices" },
      { to: "/account/deactivate", label: "Deactivate" },
    ],
  },
];

const tabClass = ({ isActive }) =>
  cn("block whitespace-nowrap rounded-full px-4 py-2 text-sm hover:bg-muted", isActive && "bg-foreground font-semibold text-background hover:bg-foreground");

export function AccountLayout() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader title="Your account" subtitle={`Signed in as ${user.email}`} />
      <section className="mx-auto max-w-6xl px-6 py-10">
        <VerifyEmailNotice />
        <div className="mt-6 grid gap-8 md:grid-cols-[200px_1fr]">
          <nav aria-label="Account" className="-mx-2 flex gap-1 overflow-x-auto px-2 md:flex-col md:overflow-visible">
            {GROUPS.map((g) => (
              <div key={g.label} className="flex gap-1 md:mb-4 md:flex-col">
                <p className="hidden px-4 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground md:block">{g.label}</p>
                {g.tabs.map((t) => (
                  <NavLink key={t.to} to={t.to} end={t.end} className={tabClass}>
                    {t.label}
                  </NavLink>
                ))}
              </div>
            ))}
          </nav>
          <div className="min-w-0">
            <Outlet />
          </div>
        </div>
      </section>
    </>
  );
}

export function Panel({ title, description, children, tone }) {
  return (
    <section className={cn("rounded-2xl border bg-card p-6", tone === "danger" && "border-destructive/50")}>
      <h2 className="font-display text-2xl">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}
