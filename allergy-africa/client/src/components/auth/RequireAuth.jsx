import { Navigate, useLocation } from "react-router";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { NotFoundPage } from "@/pages/NotFoundPage.jsx";

/**
 * Client-side guard for signed-in pages. It only improves the experience: every API route behind
 * these pages checks authentication and permissions on the server.
 */
export function RequireAuth({ permission, denied, children }) {
  // `permission` may be a list: any one of them grants access.
  const { status, can, signedOut } = useAuth();
  const location = useLocation();
  if (status === "loading") return <LoadingState className="mx-auto max-w-6xl px-6 py-16" label="Checking your session…" />;
  if (status !== "authenticated") {
    // After a deliberate sign-out, don't offer to return to the page they just left.
    if (signedOut) return <Navigate to="/login" replace state={signedOut.notice ? { notice: signedOut.notice } : undefined} />;
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (permission && !(Array.isArray(permission) ? permission.some(can) : can(permission))) {
    return denied ?? <NotFoundPage title="Access denied" message="Your account doesn't have permission to view this page." />;
  }
  return children;
}
