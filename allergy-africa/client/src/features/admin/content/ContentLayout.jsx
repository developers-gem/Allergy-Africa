import { NavLink, Outlet } from "react-router";
import { cn } from "@/lib/utils.js";
import { CONTENT_TYPE_NAMES, CONTENT_TYPES } from "./contentTypes.js";

const tab = ({ isActive }) => cn("rounded-full border px-3 py-1 text-sm hover:border-foreground", isActive && "border-foreground font-semibold");

/** Food-knowledge CMS: one tab per collection. */
export function ContentLayout() {
  return (
    <div>
      <nav aria-label="Content types" className="flex flex-wrap gap-2">
        {CONTENT_TYPE_NAMES.map((t) => (
          <NavLink key={t} to={`/admin/content/${t}`} className={tab}>
            {CONTENT_TYPES[t].plural}
          </NavLink>
        ))}
      </nav>
      <div className="mt-6">
        <Outlet />
      </div>
    </div>
  );
}
