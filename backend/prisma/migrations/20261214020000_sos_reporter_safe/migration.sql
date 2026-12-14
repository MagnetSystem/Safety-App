-- "I'm safe now": the reporter can close the emergency side of their SOS.
ALTER TYPE "NotificationType" ADD VALUE 'SOS_REPORTER_SAFE';

ALTER TABLE "incidents" ADD COLUMN "reporterSafeAt" TIMESTAMP(3);
