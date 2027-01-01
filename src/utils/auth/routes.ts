const PUBLIC_EXACT_PATHS: ReadonlySet<string> = new Set([
  "/",
  "/join",
  "/stats",
  "/api/stats/session",
  "/api/stats/honor-roll",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/robots.txt",
  "/sitemap.xml",
  "/api/health",
]);

const PUBLIC_TRAILING_PREFIXES: readonly string[] = [
  "/api/cron/",
];

const PUBLIC_ICON_PATTERN = /^\/icon(?:-[^/]+)?\.(?:svg|png|ico)$/;

export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT_PATHS.has(pathname)) {
    return true;
  }

  if (PUBLIC_ICON_PATTERN.test(pathname)) {
    return true;
  }

  return PUBLIC_TRAILING_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}
