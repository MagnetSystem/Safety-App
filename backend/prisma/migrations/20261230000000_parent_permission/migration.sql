-- Members under 18: who at the organization confirmed a parent's permission, how, and when.
-- The parent's own name and phone go in the existing "guardianName" and "guardianPhone" columns.
ALTER TABLE "members" ADD COLUMN "parentPermissionAt" TIMESTAMP(3);
ALTER TABLE "members" ADD COLUMN "parentPermissionMethod" TEXT;
ALTER TABLE "members" ADD COLUMN "parentPermissionById" TEXT;
ALTER TABLE "members" ADD COLUMN "parentPermissionByName" TEXT;
