import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { refreshSession, tokenStore } from "@/api/http.js";
import { authApi } from "@/api/services.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | authenticated | anonymous
  // Set when the user signed out on purpose (or ended their account), with an optional message.
  const [signedOut, setSignedOut] = useState(null);

  const applySession = useCallback(
    (session) => {
      tokenStore.set(session.accessToken);
      setUser(session.user);
      setStatus("authenticated");
      setSignedOut(null);
      // Lists include per-user fields such as canEdit.
      queryClient.invalidateQueries();
    },
    [queryClient],
  );

  const clearSession = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    setStatus("anonymous");
    // Drop account-only data instead of refetching it anonymously; refresh public lists (canEdit flags).
    queryClient.removeQueries({ predicate: (q) => q.meta?.private === true });
    queryClient.invalidateQueries({ predicate: (q) => q.meta?.private !== true });
  }, [queryClient]);

  useEffect(() => {
    tokenStore.onExpired(clearSession);
    let cancelled = false;
    // Restore the session from the httpOnly refresh cookie, if any.
    refreshSession()
      .then((session) => {
        if (cancelled) return;
        setUser(session.user);
        setStatus("authenticated");
        // Anything fetched while the session was being restored lacks per-user fields.
        queryClient.invalidateQueries();
      })
      .catch(() => !cancelled && setStatus("anonymous"));
    return () => {
      cancelled = true;
    };
  }, [clearSession, queryClient]);

  const value = useMemo(
    () => ({
      user,
      status,
      isAuthenticated: status === "authenticated",
      /** Permission check mirroring the server's matrix (the server enforces it regardless). */
      can: (permission) => Boolean(user?.permissions?.includes(permission)),
      login: async (credentials) => applySession(await authApi.login(credentials)),
      register: async (details) => applySession(await authApi.register(details)),
      signedOut,
      logout: async () => {
        try {
          await authApi.logout();
        } finally {
          setSignedOut({ notice: null });
          clearSession();
        }
      },
      logoutEverywhere: async () => {
        try {
          await authApi.logoutAll();
        } finally {
          setSignedOut({ notice: "You've been signed out of all devices." });
          clearSession();
        }
      },
      /** After the server has already ended the session (e.g. account deactivated), with a message for the sign-in page. */
      endSession: (notice = null) => {
        setSignedOut({ notice });
        clearSession();
      },
      /** Replace the cached user after a profile change. */
      updateUser: setUser,
      /** After a password change the server returns a new access token for this session. */
      replaceSession: (session) => {
        tokenStore.set(session.accessToken);
        setUser(session.user);
      },
    }),
    [user, status, signedOut, applySession, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
