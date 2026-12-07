import { NavLink, Outlet } from "react-router";
import { cn } from "@/lib/utils.js";
import { useModerationSummary } from "./shared.js";

const tab = ({ isActive }) => cn("rounded-full border px-3 py-1 text-sm", isActive ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground");

/** /admin/community/*: queue, reports, members and the moderation log. */
export function CommunityAdminLayout() {
  const s = useModerationSummary().data;
  return (
    <div className="space-y-6">
      <h2 className="font-display text-2xl">Community moderation</h2>
      <nav aria-label="Community moderation" className="flex flex-wrap gap-2">
        <NavLink end to="/admin/community" className={tab}>Queue{s ? ` (${s.pending.total + s.safety.total})` : ""}</NavLink>
        <NavLink to="/admin/community/reports" className={tab}>Reports{s ? ` (${s.reports.open}${s.reports.high ? `, ${s.reports.high} high priority` : ""})` : ""}</NavLink>
        <NavLink to="/admin/community/members" className={tab}>Members{s ? ` (${s.restrictedUsers} restricted)` : ""}</NavLink>
        <NavLink to="/admin/community/log" className={tab}>Moderation log</NavLink>
      </nav>
      <Outlet />
    </div>
  );
}
