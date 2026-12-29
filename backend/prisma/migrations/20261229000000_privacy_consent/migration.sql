-- Which version of the privacy policy and terms the person agreed to, and when.
ALTER TABLE "users" ADD COLUMN "privacyVersion" TEXT;
ALTER TABLE "users" ADD COLUMN "privacyAcceptedAt" TIMESTAMP(3);
