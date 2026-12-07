// Per-process burst protection for interactive GitHub metadata requests.
// The processing service separately enforces its costly work budget in PostgreSQL.
const windows = new Map<string, { used: number; end: number }>();
export function allowControlRequest(organizationId: string, now = Date.now()) {
  let entry = windows.get(organizationId);
  if (!entry || now >= entry.end) {
    if (windows.size >= 4096) {
      for (const [id, window] of windows) if (window.end <= now) windows.delete(id);
      if (!windows.has(organizationId) && windows.size >= 4096) return false;
    }
    entry = { used: 0, end: now + 60_000 };
    windows.set(organizationId, entry);
  }
  return ++entry.used <= 40;
}
export const tooManyRequests = () => Response.json({ code: 'RATE_LIMITED', message: 'Too many requests. Try again in one minute.' }, { status: 429, headers: { 'Retry-After': '60' } });
