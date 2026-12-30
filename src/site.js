// Exact host comparison. Never compares URL strings by prefix, so
// https://example.com can not match https://example.com.evil.test.
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function parsePage(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.protocol === "https:") return url;
  if (url.protocol === "http:" && LOOPBACK.has(url.hostname)) return url;
  return null;
}

function parseSaved(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const text = raw.trim();
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

const bare = (host) => host.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");

export function sameSite(savedUrl, page) {
  const saved = parseSaved(savedUrl);
  return Boolean(saved && page) && bare(saved.hostname) === bare(page.hostname) && saved.port === page.port;
}
