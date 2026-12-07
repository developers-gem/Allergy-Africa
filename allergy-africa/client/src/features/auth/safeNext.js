/** Only same-site relative paths are accepted as redirect targets (prevents open redirects). */
export function safeNext(value) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/";
}
