import { useState } from "react";

/**
 * Reads ?token= once and removes it from the address bar, so it doesn't stay in history or get
 * copied along with the URL.
 */
export function useTokenFromUrl() {
  const [token] = useState(() => {
    const url = new URL(window.location.href);
    const value = url.searchParams.get("token");
    if (value) {
      url.searchParams.delete("token");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    return value;
  });
  return token;
}
