-- Historical measured runs used v1. New runs set their version and rule coverage
-- in the same transaction that publishes their findings.
ALTER TABLE "AnalysisRun"
ADD COLUMN "scoreVersion" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "rulesEvaluated" INTEGER;
