import { Link } from "react-router";
import { NAV_LINKS } from "./navLinks.js";

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          Educational only — recipes vary by cook. Always ask, and carry prescribed medication. Not medical advice.
        </p>
        <nav aria-label="Footer" className="flex flex-wrap gap-4 text-xs">
          {NAV_LINKS.map((l) => (
            <Link key={l.to} to={l.to} className="text-muted-foreground hover:text-foreground">
              {l.label}
            </Link>
          ))}
          <Link to="/feedback" className="text-muted-foreground hover:text-foreground">
            Send feedback
          </Link>
          <Link to="/privacy" className="text-muted-foreground hover:text-foreground">
            Privacy Policy
          </Link>
          <Link to="/terms" className="text-muted-foreground hover:text-foreground">
            Terms &amp; Conditions
          </Link>
        </nav>
      </div>
    </footer>
  );
}
