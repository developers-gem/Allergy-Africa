import { Link, useLocation } from "react-router";

export function SignInPrompt({ label }) {
  const location = useLocation();
  const next = encodeURIComponent(location.pathname + location.search);
  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="flex gap-2">
        <Link to={`/login?next=${next}`} className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">
          Sign in
        </Link>
        <Link to={`/register?next=${next}`} className="rounded-full border px-5 py-2.5 text-sm font-semibold hover:border-foreground">
          Create account
        </Link>
      </div>
    </div>
  );
}
