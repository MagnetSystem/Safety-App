-- SOS: live-location trail, "I'm on it" acknowledgement, and escalation when nobody responds.
-- AlterEnum


ALTER TYPE "NotificationType" ADD VALUE 'SOS_ACKNOWLEDGED';
ALTER TYPE "NotificationType" ADD VALUE 'SOS_ESCALATED';

-- AlterTable
ALTER TABLE "incidents" ADD COLUMN     "acknowledgedAt" TIMESTAMP(3),
ADD COLUMN     "acknowledgedByName" TEXT,
ADD COLUMN     "acknowledgedByUserId" TEXT,
ADD COLUMN     "escalationLevel" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastLocationAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "incident_locations" (
    "id" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incident_locations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "incident_locations_incidentId_createdAt_idx" ON "incident_locations"("incidentId", "createdAt");

-- CreateIndex
CREATE INDEX "incidents_acknowledgedByUserId_idx" ON "incidents"("acknowledgedByUserId");

-- Escalation scans only unanswered SOS alerts, so a partial index stays tiny (not expressible in Prisma).
CREATE INDEX "incidents_unacknowledged_sos_idx" ON "incidents"("createdAt")
  WHERE "type" = 'EMERGENCY' AND "acknowledgedAt" IS NULL;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_acknowledgedByUserId_fkey" FOREIGN KEY ("acknowledgedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_locations" ADD CONSTRAINT "incident_locations_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row-level security: a trail row is visible exactly when its incident is.
ALTER TABLE "incident_locations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "incident_locations" FORCE ROW LEVEL SECURITY;
CREATE POLICY incident_locations_isolation ON "incident_locations"
  USING (
    app_bypass_rls()
    OR EXISTS (SELECT 1 FROM "incidents" i WHERE i.id = "incident_locations"."incidentId")
  );
