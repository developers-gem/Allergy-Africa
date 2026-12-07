import { useCallback, useSyncExternalStore } from "react";
import { accountApi } from "@/api/services.js";
import { useAuth } from "@/context/AuthContext.jsx";

const KEY = "aa.language";
const listeners = new Set();
const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
let snapshot = typeof window === "undefined" ? null : read();

/**
 * The language the person chose in the language hub. It sets the default answer language of the AI
 * checker and the language of new community questions. Remembered on this device; for signed-in
 * users `choose(code, { save: true })` also stores it on their profile.
 */
export function usePreferredLanguage() {
  const { user, updateUser } = useAuth();
  const local = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snapshot,
    () => null,
  );
  const choose = useCallback(
    async (code, { save = false } = {}) => {
      snapshot = code;
      try {
        localStorage.setItem(KEY, code);
      } catch {
        /* storage unavailable: keep it for this visit */
      }
      listeners.forEach((l) => l());
      if (save && user) {
        const res = await accountApi.update({ preferredLanguage: code });
        if (res?.user) updateUser(res.user);
      }
    },
    [user, updateUser],
  );
  return { code: local ?? user?.preferredLanguage ?? "en", chosen: Boolean(local), choose };
}
