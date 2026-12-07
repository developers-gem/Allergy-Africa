import { buttonClass } from "@/components/common/button.js";
import { Link } from "react-router";

/** Shown inside the admin shell when a section isn't available to this account (or doesn't exist). */
export function AdminDenied({ title = "Access denied", message = "Your role doesn't include this section. Ask a super administrator if you need it." }) {
  return (
    <div className="rounded-2xl border bg-card p-8 text-center">
      <title>{`${title} — Administration — AllergyAfrica`}</title>
      <h1 className="font-display text-3xl">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{message}</p>
      <Link to="/admin" className={buttonClass({ className: "mt-6 inline-block" })}>Back to the dashboard</Link>
    </div>
  );
}
