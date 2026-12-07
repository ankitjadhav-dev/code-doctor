-- Nullable coverage distinguishes legacy reports from a measured zero.
ALTER TABLE "AnalysisRun"
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "leaseExpiresAt" TIMESTAMP(3),
  ADD COLUMN "filesAnalyzed" INTEGER,
  ADD COLUMN "skippedFiles" INTEGER,
  ADD COLUMN "findingsTruncated" BOOLEAN;

CREATE INDEX "AnalysisRun_organizationId_status_leaseExpiresAt_idx"
  ON "AnalysisRun"("organizationId", "status", "leaseExpiresAt");

ALTER TABLE "Organization" ADD COLUMN "explanationsRequestedAt" TIMESTAMP(3);
