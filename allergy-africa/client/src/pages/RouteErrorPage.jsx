import { buttonClass } from "@/components/common/button.js";
import { useEffect } from "react";
import { isRouteErrorResponse, Link, useRouteError } from "react-router";
import { isStaleChunkError, reloadOnceForNewRelease, reportError } from "@/lib/monitoring.js";

/** Last-resort boundary for render errors; rendered without the site layout so it cannot fail the same way. */
export function RouteErrorPage() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  if (import.meta.env.DEV) console.error(error);
  useEffect(() => {
    if (notFound) return;
    if (isStaleChunkError(error) && reloadOnceForNewRelease()) return;
    reportError(error);
  }, [error, notFound]);
  return (
    <main className="mx-auto max-w-xl px-6 py-24 text-center">
      <title>Something went wrong — AllergyAfrica</title>
      <h1 className="font-display text-4xl">{notFound ? "Page not found" : "Something went wrong"}</h1>
      <p className="mt-4 text-muted-foreground">{notFound ? "That page doesn't exist." : "An unexpected error occurred. Please reload the page."}</p>
      <div className="mt-8 flex justify-center gap-3">
        <button type="button" onClick={() => window.location.reload()} className="rounded-full border px-6 py-3 font-semibold">Reload</button>
        <Link to="/" className={buttonClass({ size: "lg" })}>Home</Link>
      </div>
    </main>
  );
}
