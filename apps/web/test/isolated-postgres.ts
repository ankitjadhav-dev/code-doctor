/** Opt-in database fixtures must never run against a development or hosted database. */
export function requireIsolatedPostgres(raw = process.env.DATABASE_URL) {
  let url: URL | undefined;
  try { if (raw) url = new URL(raw); } catch { /* Never include the input URL in a diagnostic. */ }
  if (!url || !['postgresql:', 'postgres:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      !/^\/code_doctor_test(?:_[a-f0-9]{32})?$/.test(url.pathname) ||
      [...url.searchParams].some(([name, value]) => name !== 'schema' || value !== 'public')) {
    throw new Error('Integration tests require a dedicated loopback code_doctor_test database (optionally suffixed with a 32-hex nonce).');
  }
}
