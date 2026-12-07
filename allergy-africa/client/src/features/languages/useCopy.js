import { useEffect, useRef, useState } from "react";

/** Click-to-copy with a short "Copied" confirmation. `failed` is set when the clipboard is unavailable. */
export function useCopy() {
  const [state, setState] = useState({ id: null, failed: false });
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async (id, text) => {
    let failed = false;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      failed = true; // the text stays on screen to show the cook
    }
    setState({ id, failed });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState({ id: null, failed: false }), 2000);
  };
  return { copiedId: state.id, copyFailed: state.failed, copy };
}
