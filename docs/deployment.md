# Deploying the web application

This is a release procedure, not a deployment record. The public sample needs no connected repository; the production **build** still requires valid application configuration.

## Hosting and cost

For a personal, non-commercial portfolio, Vercel Hobby with a separate PostgreSQL database such as Neon is one option. Check [Hobby eligibility and limits](https://vercel.com/docs/plans/hobby), the [Neon plan](https://neon.com/pricing), and account budgets before provisioning anything. A free web host does not make the database or Gemini free. Leave AI unconfigured for a deterministic-only deployment.

Configure **one Next.js project**, not a project per workspace package:

| Project setting | Value |
| --- | --- |
| Framework / runtime | Next.js / Node.js 22.x (matches CI); not static export or Edge |
| Root directory | `apps/web`; enable access to sources outside that directory for the lockfile and workspace packages |
| Package manager | Corepack, `pnpm@11.19.0` pinned in the repository root; on Vercel set `ENABLE_EXPERIMENTAL_COREPACK=1` for the build |
| Install command (from `apps/web`) | `cd ../.. && corepack pnpm install --frozen-lockfile` |
| Build command (from `apps/web`) | `cd ../.. && corepack pnpm db:generate && corepack pnpm --filter @code-doctor/web build` |
| Output directory | Leave the framework default; the build writes `apps/web/.next` |

See [Vercel monorepo settings](https://vercel.com/docs/monorepos/monorepo-faq) and [package-manager pinning](https://vercel.com/docs/package-managers). On another Node host the equivalent repository-root commands are `pnpm install --frozen-lockfile`, `pnpm db:generate`, `pnpm build`, then `pnpm --filter @code-doctor/web exec next start` behind HTTPS.

The processing and Gemini routes declare **60 seconds** of function time. Processing reserves a **30-second work budget** and fences interrupted attempts with a 60-second lease. Gemini has a **45-second provider deadline** inside its 60-second route. Configure the host and reverse proxy accordingly; a platform timeout is not a background worker. Check the deployed limits, including whether Fluid Compute is enabled, against [Vercel function duration](https://vercel.com/docs/functions/configuring-functions/duration).

## Database and secrets

Use a separate database/role per environment. In a serverless web deployment, set `DATABASE_URL` to the provider's **pooled TLS URL** for the runtime role. In a separate trusted release shell/job, inject the **direct TLS URL** for the migration role as `DATABASE_URL`, pointing at the **same database and schema**. This Prisma 6 schema reads only `DATABASE_URL`; a variable named `DIRECT_URL` alone has no effect. Do not distribute the migration credential to the app. See [Neon’s connection guide](https://neon.com/docs/connect/connection-pooling).

From the repository root with the release credentials supplied by a secret manager:

```sh
pnpm install --frozen-lockfile
pnpm --filter @code-doctor/database exec prisma migrate deploy
pnpm --filter @code-doctor/database exec prisma migrate status
```

Review the migration SQL and verify the target/backup before this step. On upgrade, `20261124020000_reverify_installations` suspends pre-existing installation links until their owners link them again; it does not delete report history. Do not run migrations during every preview build. Do not use `migrate dev`, `db push`, or a database reset in production.

In the production host's encrypted settings, supply the web app's pooled `DATABASE_URL`, a stable random `AUTH_SECRET` (32+ characters), `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, `AUTH_URL`, and `NEXT_PUBLIC_APP_URL`. For repository access, also set `GITHUB_APP_ID` and the complete matching `GITHUB_APP_PRIVATE_KEY` PEM; installation links use the slug returned by GitHub. For optional Gemini, supply `GEMINI_API_KEY` and an enabled `GEMINI_MODEL`. Only the public origin belongs under a `NEXT_PUBLIC_` key. Never copy CI values, disable validation, or attach production credentials to untrusted previews. Redeploy after changing build-time configuration.

## HTTPS and GitHub registrations

Set `AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the **same stable HTTPS origin**, without a callback path. Use distinct local and production registrations; a random preview hostname is not the application's production origin.

| GitHub developer setting | Production value |
| --- | --- |
| OAuth App → Homepage URL | `<https-origin>` |
| OAuth App → Authorization callback URL | `<https-origin>/api/auth/callback/github` |
| GitHub App → Homepage URL | `<https-origin>` |
| GitHub App → Setup URL (post-install redirect) | `<https-origin>/api/v1/github/installations/callback` |

Replace `<https-origin>` with the assigned HTTPS origin. OAuth is for identity only. For the repository App, leave OAuth-during-installation and webhooks off. Grant Metadata: read and Contents: read; add organization Members: read only if supporting organization installations with live admin verification. Choose selected repositories for the demo. The post-install Setup URL is **not** the GitHub App user-authorization callback. See [GitHub App registration](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app).

Auth.js uses secure cookies on HTTPS. Keep its defaults; don't disable Secure, HttpOnly or CSRF protections. Vercel supplies trusted host information. For another reverse proxy, enforce the canonical host, overwrite forwarded host/protocol headers at the trusted boundary, and only then enable `AUTH_TRUST_HOST=true` if required. Do not set it to trust arbitrary inbound headers. See [Auth.js deployment](https://authjs.dev/getting-started/deployment) and [cookie defaults](https://authjs.dev/reference/nextjs).

## Optional tests before release

Normal `pnpm test` requires neither a real repository nor a Gemini call. For **real PostgreSQL integration** use a *fresh, dedicated loopback database*, never a hosted branch or the local development database. The test guards accept only `code_doctor_test` or `code_doctor_test_<32 lowercase hex characters>` on loopback; the only allowed URL option is `schema=public`.

1. Create a **new** empty local database with that name (e.g. PostgreSQL `createdb --template=template0 code_doctor_test`; if it already exists, use a fresh suffixed name). Use a clean shell with `DATABASE_URL` explicitly injected for that database. Verify the target before migrating: the guard protects test fixtures, **not** the Prisma CLI.
2. From the repository root, run:

   ```powershell
   pnpm db:generate
   pnpm --filter @code-doctor/database exec prisma migrate deploy
   $env:CODE_DOCTOR_POSTGRES_TEST = '1'
   pnpm --filter @code-doctor/web exec vitest run --maxWorkers=1 features/github/bind-installation.postgres.test.ts features/analyses/analysis-processing.postgres.test.ts
   Remove-Item Env:CODE_DOCTOR_POSTGRES_TEST
   ```

3. Those suites mock GitHub, write UUID-scoped fixtures, and clean them up. Dispose **only** of the database you just created after rechecking its name. Close the test shell before working on other environments.

The separate `CODE_DOCTOR_LIVE_GEMINI` and `CODE_DOCTOR_LIVE_REMEDIATION` opt-ins send synthetic inputs to the **real** provider. Leave both unset in CI and normal verification. Only opt in with explicit approval, a server-side test key, and a checked quota/billing plan: they may consume paid tokens. See [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing/).

## Release smoke test

Open `/demo`, then sign in from the canonical HTTPS origin. Verify a secure session and sign-out without logging cookie contents. Connect a test installation limited to a repository you control. Select a branch, queue and process a run, confirm the stored commit SHA and evidence after refreshing, and print the report. Verify history, and cancel a separate queued run. Test AI independently only if enabled and consented to. A build alone does not verify production callbacks, database connectivity, or provider access.
