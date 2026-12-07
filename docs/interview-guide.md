# Code Doctor interview guide

## Two-minute demo walkthrough

1. Sign in with GitHub. The Auth.js callback creates a personal workspace and owner membership for a new user.
2. Open **New analysis** and connect a GitHub App installation. The browser receives an installation URL, not an installation token.
3. Select an installation, repository, and branch. Repository and branch lists are paginated and backed by server-side authorization checks.
4. Start analysis. The server revalidates the installation/repository, resolves the branch through GitHub, and persists the returned commit SHA in a `QUEUED` analysis run.
5. Run the queued analysis, or select **Create and Run** at creation. Open a finding, inspect its retained marker and compare the health score with the stated scan coverage. Reopen the report from history or export it to PDF. A separate queued run can be cancelled before execution.

## Design questions and concise answers

### Why use GitHub OAuth and a GitHub App?

OAuth identifies the user with a minimal identity scope. The GitHub App provides separately installable, least-privilege repository access. This avoids treating a person’s OAuth token as broad repository authorization.

### How do you prevent cross-organization access?

Every control-plane route begins at the authenticated workspace. Installation, repository, analysis-run, and cancellation queries include the organization ID. Branch and analysis creation additionally recheck the live GitHub App access rather than trusting cached repository rows.

### Why resolve a SHA at creation time?

A branch can move after a user selects it. Persisting the server-resolved SHA makes the future analysis input immutable and auditable. The client never supplies the SHA used by a run.

### Why does pagination have a cap?

GitHub lists can be large. Fifty-item pages and a 100-page ceiling make each request predictable and prevent a single request sequence from becoming unbounded. Cursors are opaque and validated server-side.

### Why is there no worker yet?

The MVP scans a bounded set of commit-pinned files in a user-triggered request. An atomic claim and a lease prevent two requests from publishing competing results. If a request is interrupted, recovery is explicit and capped at two attempts. There is no process draining the queue while the user is away.

### What security property does signed installation state provide?

The state is short-lived and HMAC-signed with `AUTH_SECRET`, and is bound to both user and organization. A callback cannot persist an installation if state is missing, altered, expired, or belongs to another authenticated workspace.

## Honest status statement

Findings and versioned scores come from deterministic JS/TS rules, not an AI assessment. Optional Gemini guidance uses consented rule counts or one canonical syntax marker, never raw source. If Gemini is unavailable, the report, recommendations and PDF still work. Code Doctor does not execute repository code, apply fixes or certify that a repository is secure.
