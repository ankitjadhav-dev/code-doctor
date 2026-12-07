# Phase 2: GitHub control plane

## Scope

Phase 2 is a control plane, not an analyzer. It lets a signed-in user connect a GitHub App installation, enumerate repositories and branches authorized by that installation, and persist a queued request pinned to a commit SHA. It never downloads or executes repository source.

## Request path

```mermaid
sequenceDiagram
  participant U as User
  participant W as Next.js control plane
  participant D as PostgreSQL
  participant G as GitHub App API

  U->>W: Sign in through GitHub OAuth
  W->>D: Create personal organization on first login
  U->>W: Connect GitHub App
  W->>W: Sign state(user, organization, expiry)
  W->>G: Send user to App installation flow
  G->>W: Callback with installation_id and state
  W->>W: Verify state and authenticated workspace
  W->>G: Verify installation metadata
  W->>D: Persist installation metadata only
  U->>W: Select repository and branch
  W->>G: Revalidate access and resolve branch SHA
  W->>D: Create QUEUED AnalysisRun and events
```

## Boundaries and trade-offs

- **OAuth is identity only.** Auth.js asks for `read:user user:email`; repository access comes only from a GitHub App installation token held server-side.
- **Authorization is layered.** `requireWorkspace()` supplies the authenticated user and organization. Database lookups are organization-scoped, and the GitHub App is queried again before refs are exposed or an analysis is created.
- **Mutable branches become immutable inputs.** The browser submits a branch name. The server asks GitHub for the branch and stores the returned commit SHA. A supplied SHA is not part of the API contract and cannot override the result.
- **Installation callbacks resist cross-session confusion.** The connect route signs a short-lived state using `AUTH_SECRET`; the callback verifies signature, expiry, user, and organization before persisting the installation.
- **Pagination is deliberately bounded.** Repository and branch lists use GitHub pagination, return opaque `nextCursor` values, fetch 50 items at a time, and reject malformed or pages beyond 100. This avoids an unbounded request while supporting normal organizations.
- **Processing is bounded and synchronous.** A user action atomically claims `QUEUED → RUNNING`, retrieves a capped source subset, and persists `COMPLETED` or `FAILED`. There is no worker, durable job claim, or background retry system.

## Persistence

- `Organization` and `Membership` establish the tenant boundary.
- `GitHubInstallation` stores safe installation metadata and never an installation token.
- `Repository` stores safe metadata synchronized from GitHub, but it is not proof of current access.
- `AnalysisRun` stores the selected branch, resolved SHA, status, and timestamps.
- `AnalysisEvent` is append-only lifecycle context for the run.

The schema contains future score/finding models, but Phase 2 does not create or display source-derived scores or findings.

## Deployment procedure

Use the [current deployment runbook](../deployment.md). It covers this control plane **and** the subsequent analysis/reporting features, including request duration, migrations, optional AI, and end-to-end release checks.

## Later work

A future analysis worker must run outside the web process with strict resource limits and an untrusted-repository boundary. It may fetch controlled source data only after its threat model, isolation, retention, and secret-redaction strategy are implemented. Scanning, findings, scores, AI interpretation, queues, and automated remediation are not Phase 2 behavior.
