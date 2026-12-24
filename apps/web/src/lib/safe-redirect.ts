/** Only ever sends people to a page of this app, never to another website. */
export function safeRedirect(target: string | null, fallback = "/home") {
  if (!target || !target.startsWith("/")) return fallback;
  try {
    const url = new URL(target, "http://app.invalid");
    return url.origin === "http://app.invalid" ? url.pathname + url.search + url.hash : fallback;
  } catch {
    return fallback;
  }
}
