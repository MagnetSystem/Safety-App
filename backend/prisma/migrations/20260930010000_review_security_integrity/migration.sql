-- Add retry keys and server-owned upload grants without rewriting historical rows.
ALTER TABLE "incidents" ADD COLUMN "clientRequestId" TEXT;
CREATE UNIQUE INDEX "incidents_clientRequestId_key" ON "incidents"("clientRequestId");

CREATE TABLE "evidence_upload_reservations" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "incidentId" TEXT NOT NULL REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "storagePath" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "type" "EvidenceType" NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "evidence_upload_reservations_storagePath_key" ON "evidence_upload_reservations"("storagePath");
CREATE INDEX "evidence_upload_reservations_expiresAt_idx" ON "evidence_upload_reservations"("expiresAt");
ALTER TABLE "evidence_upload_reservations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "evidence_upload_reservations" FORCE ROW LEVEL SECURITY;
CREATE POLICY evidence_upload_reservations_isolation ON "evidence_upload_reservations"
  USING (app_bypass_rls() OR "userId" = app_user_id())
  WITH CHECK (app_bypass_rls() OR (
    "userId" = app_user_id()
    AND EXISTS (SELECT 1 FROM "incidents" i WHERE i.id = "evidence_upload_reservations"."incidentId")
  ));
