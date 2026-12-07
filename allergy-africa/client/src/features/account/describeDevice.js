/** Human-readable "Browser on OS" from a user-agent string (best effort, for the devices list). */
export function describeDevice(userAgent) {
  if (!userAgent) return "Unknown device";
  const ua = userAgent;
  const browser =
    (/Edg\//.test(ua) && "Edge") ||
    (/OPR\/|Opera/.test(ua) && "Opera") ||
    (/SamsungBrowser/.test(ua) && "Samsung Internet") ||
    (/Firefox\//.test(ua) && "Firefox") ||
    (/Chrome\/|CriOS/.test(ua) && "Chrome") ||
    (/Safari\//.test(ua) && "Safari") ||
    null;
  const os =
    (/Android/.test(ua) && "Android") ||
    (/iPhone|iPad|iPod/.test(ua) && "iOS") ||
    (/Windows/.test(ua) && "Windows") ||
    (/Mac OS X|Macintosh/.test(ua) && "macOS") ||
    (/CrOS/.test(ua) && "ChromeOS") ||
    (/Linux/.test(ua) && "Linux") ||
    null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? ua.slice(0, 60);
}
