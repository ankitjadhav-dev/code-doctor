-- Legacy callbacks did not prove GitHub account ownership. Keep history and metadata,
-- but require a newly verified callback before granting further repository access.
UPDATE "GitHubInstallation" SET "suspendedAt" = CURRENT_TIMESTAMP WHERE "suspendedAt" IS NULL;
