// Responses are selected from this catalog. Never serialize an SDK error (whose
// request headers, URL, message or response body may contain private data).
const failures = {
  APP_CONFIG: [503, 'GitHub App authentication is unavailable. Check the App ID and its matching RSA private key, including both PEM header lines and line breaks. Restart the web server after configuration changes.'],
  ACCOUNT: [401, 'Could not identify the linked GitHub account. Sign in again with the account that owns the installation.'],
  INPUT: [400, 'Enter a GitHub organization login, not a URL, then try again.'],
  UNAVAILABLE: [404, 'No accessible active installation was found for that account. Check that the correct App is installed, is not suspended, and has the intended repository access.'],
  PERMISSION: [403, 'Ownership could not be verified. Use the personal installation owner, or an active GitHub organization owner with the App’s Members: read permission.'],
  BOUND: [409, 'This installation cannot be assigned to this workspace. Use the workspace that originally linked it.'],
  LIMITED: [429, 'GitHub is rate-limiting requests. Wait before trying again.'],
  SERVICE: [503, 'The connection service is temporarily unavailable. Try again shortly; if it persists, check GitHub connectivity and database availability.'],
} as const;

export function installationFailure(error: unknown) {
  const e = error && typeof error === 'object' ? error as { code?: string; message?: string; status?: number; response?: { headers?: Record<string, string | undefined> } } : {};
  const headers = e.response?.headers;
  let code: keyof typeof failures = 'SERVICE';
  if (e.code === 'P2002' || e.code === 'P2025') code = 'BOUND';
  else if (e.status === 429 || (e.status === 403 && (headers?.['x-ratelimit-remaining'] === '0' || headers?.['retry-after'] || (typeof e.message === 'string' && /rate limit/i.test(e.message))))) code = 'LIMITED';
  else if (e.status === 401 || e.message === 'GITHUB_APP_NOT_CONFIGURED' || e.message === 'INVALID_APP_KEY') code = 'APP_CONFIG';
  else if (e.message === 'IDENTITY_REQUIRED') code = 'ACCOUNT';
  else if (e.message === 'INVALID_LOGIN' || e.message === 'INVALID_INSTALLATION') code = 'INPUT';
  else if (e.status === 404 || e.message === 'INSTALLATION_UNAVAILABLE') code = 'UNAVAILABLE';
  else if (e.status === 403 || e.message === 'ADMIN_REQUIRED' || e.message === 'INSTALLATION_OWNER_REQUIRED') code = 'PERMISSION';
  const [status, message] = failures[code];
  return { status, body: { code, message } };
}
