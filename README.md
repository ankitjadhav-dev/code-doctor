# Code Doctor

Code Doctor reviews a pinned GitHub commit for specific JavaScript and TypeScript patterns. Reports show the rule, location, retained syntax evidence, measured coverage, and versioned health scores. Explore the built-in sample at `/demo` without connecting a repository.

The read-only GitHub App fetches a bounded set of Git blobs into memory. Code Doctor does **not** clone repositories, run their code, or apply patches. Optional Gemini review is separate from deterministic results.

## What is implemented

- GitHub sign-in through Auth.js, using identity-only OAuth scopes (`read:user user:email`)
- Automatic personal organization and owner membership on first sign-in
- GitHub App installation connection, persisted per organization
- A short-lived, HMAC-signed installation state bound to the authenticated user and organization
- Organization-scoped installation, repository, branch, and analysis-run authorization
- Bounded GitHub repository and branch pagination (50 items per page; maximum 100 pages)
- Server-side branch resolution to an immutable commit SHA before an analysis run is queued
- Persisted queued-analysis history, lifecycle events, and cancellation of `QUEUED` runs only
- Create and run immediately, or leave a request queued for later processing
- Searchable, printable reports and organization-scoped history; comparable health trends where coverage permits

## Architecture

```mermaid
flowchart LR
  Browser[Browser] --> Web[Next.js App Router\ncontrol plane]
  Web --> Auth[Auth.js + GitHub OAuth\nidentity only]
  Web --> DB[(PostgreSQL + Prisma)]
  Web --> App[GitHub App\ninstallation token, server only]
  App --> GitHub[Authorized GitHub repositories]
  Web --> Scan[Request-bound AST scan]
  Scan --> DB
  Web -. explicit consent .-> AI[Optional Gemini review]
```

Domain contracts live in `packages/contracts`; Prisma access lives in `packages/database`; the web control plane lives in `apps/web`. This separation lets a future isolated worker use the same contracts without importing UI code. See [Phase 2 control-plane design](docs/architecture/phase-2-control-plane.md) and the [ADRs](docs/adr).

## Stack

- Next.js App Router, React, TypeScript (strict)
- Tailwind CSS and shadcn/ui-style components
- PostgreSQL and Prisma
- Auth.js with GitHub OAuth
- Octokit / GitHub App installation clients
- pnpm workspaces and Turborepo
- Vitest and Testing Library

## Local setup

Prerequisites: Node.js 22+, pnpm 11+, PostgreSQL 16+, a GitHub OAuth application, and (for repository connection) a GitHub App.

1. Install dependencies:

   ```powershell
   pnpm install --frozen-lockfile
   ```

2. Use [`.env.example`](.env.example) as the variable reference. Next.js runs from `apps/web` and reads `apps/web/.env.local`. With your legitimate local database URL in the ignored root `.env`, `node scripts/setup-local-env.mjs` prepares a missing web file, including a random Auth.js secret and localhost URLs. It never replaces an existing file. Fill in the actual GitHub credentials locally. The Prisma CLI uses an injected `DATABASE_URL` first; in development it also accepts the database package's existing dotenv or the root `.env`.

   Never commit either file or paste their values into logs.

3. Generate the Prisma client and apply development migrations:

   ```powershell
   pnpm db:generate
   pnpm --filter @code-doctor/database exec prisma migrate deploy
   ```

   Run these from the repository root after checking the intended local database. Use `migrate deploy` for existing migrations and reserve `db:migrate:dev` for developing new migrations. Production migration jobs must inject the direct `DATABASE_URL`; see the [deployment runbook](docs/deployment.md).

4. Start the app:

   ```powershell
   pnpm dev
   ```

   Open `http://localhost:3000` unless `NEXT_PUBLIC_APP_URL` specifies another local origin.

### Environment variables

| Variable                                   | Required                           | Purpose                                                                           |
| ------------------------------------------ | ---------------------------------- | --------------------------------------------------------------------------------- |
| `DATABASE_URL`                             | Yes                                | PostgreSQL connection used by Prisma                                              |
| `AUTH_SECRET`                              | Yes                                | Auth.js secret and HMAC key for installation state; use 32+ random characters     |
| `AUTH_URL`                                 | Recommended                        | Canonical application origin for Auth.js                                          |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET`    | Yes                                | GitHub OAuth application credentials for sign-in only                             |
| `GITHUB_APP_ID` / `GITHUB_APP_PRIVATE_KEY` | Required for GitHub App connection | Server-only GitHub App credentials; private keys may use literal `\n` line breaks |
| `GITHUB_APP_SLUG`                         | Not required                       | Legacy setting; installation links use the authenticated App's metadata           |
| `GEMINI_API_KEY` / `GEMINI_MODEL`           | Optional                           | Server-only Gemini key and model; deterministic reports do not require a key      |
| `NEXT_PUBLIC_APP_URL`                      | Yes                                | Public application URL; safe to expose to the browser                             |

The environment schema intentionally rejects missing production values. The earlier local `pnpm build` failure occurred because `next build` did not receive these values in the `apps/web` environment; it was not caused by a source-code compilation error.

## GitHub configuration

Code Doctor uses two intentionally separate GitHub integrations:

1. **GitHub OAuth / Auth.js** signs a person in and requests only `read:user user:email`. It does not provide repository access.
2. **GitHub App** grants repository access through an installation token that is created server-side only. Tokens are never returned to the browser, placed in URLs, logged, or stored in PostgreSQL.

Configure the OAuth application callback URL as:

```text
<application-origin>/api/auth/callback/github
```

Configure the GitHub App setup callback URL as:

```text
<application-origin>/api/v1/github/installations/callback
```

Replace `<application-origin>` with the real local or deployed origin; do not register a placeholder production domain. Configure the GitHub App with read-only repository metadata and contents access sufficient for the GitHub APIs used by the control plane. Do not grant write permissions, webhooks, commit statuses, or pull-request permissions for the current phase.

The installation callback verifies a short-lived signed `state` value bound to the current user and organization before persisting the installation. Each repository and branch request rechecks organization ownership and current GitHub access. The server resolves and persists the selected branch's commit SHA; client input cannot override it.

## Commands

```text
pnpm dev                         Start development tasks
pnpm build                       Run the production build
pnpm lint                        Run ESLint with zero warnings
pnpm format                      Format source with Prettier
pnpm format:check                Check formatting
pnpm typecheck                   Run strict TypeScript checks
pnpm test                        Run workspace tests
pnpm db:generate                 Generate Prisma Client
pnpm db:validate                 Validate the Prisma schema
pnpm db:migrate:dev -- --name X  Create/apply a development migration
```

## Testing and troubleshooting

Run the normal validation suite before a checkpoint:

```powershell
pnpm typecheck
pnpm lint
pnpm test
git diff --check
```

- **Build reports invalid environment variables:** place the required non-secret values and secrets in `apps/web/.env.local` (or inject them through your host's environment settings). Do not weaken `apps/web/lib/env.ts` or add fallback credentials.
- **Prisma cannot connect:** confirm PostgreSQL is running, the target database exists, and `DATABASE_URL` is available to the Prisma command.
- **App installed but no workspace link:** choose **Link my existing installation** in New Analysis. Fresh installations use the signed setup callback. Organization installations additionally require an active organization owner and read-only Members permission; personal installations do not.
- **App authentication error:** use the numeric App ID and the matching complete RSA PEM from that App, not the file path or OAuth secret. Include the beginning and ending PEM lines. In the ignored web environment, use quoted multiline text or literal `\n` separators, then restart Next.js. Never paste the key into support logs.
- **Gemini configuration:** set `GEMINI_API_KEY=<your-server-side-key>` and `GEMINI_MODEL=gemini-3.1-flash-lite` in the web environment. Restart the app and use the configured application origin (including port). Guided review shares rule counts; per-finding suggestions require separate consent for a limited syntax marker. Neither sends full source, changes scores, or applies code.
- **Repository or branch is unavailable:** check that the App installation belongs to the current Code Doctor organization and continues to authorize that repository. Cached metadata is not treated as proof of current access.

## Deployment

Start with the [deployment runbook](docs/deployment.md): Vercel project settings for `apps/web`, pooled vs. direct PostgreSQL connections, GitHub callbacks, secure cookies, and a release smoke test. The [isolated verification steps](docs/deployment.md#optional-tests-before-release) keep test fixtures off the development and hosted databases. No public deployment is asserted here.

## Product status

An analysis request can be explicitly processed from `QUEUED` through a bounded synchronous `RUNNING` request to `COMPLETED` or `FAILED`; it records lifecycle events and may be cancelled while queued. This is not durable background processing and is intentionally limited by source-retrieval caps.

Processing is user-triggered, not a durable worker. Scores describe only the retained findings and evaluated rules, not a comprehensive security assessment. No repository write permissions, uploads, or automatic fixes are used.

For a concise walkthrough and interview discussion prompts, see [Interview guide](docs/interview-guide.md).
