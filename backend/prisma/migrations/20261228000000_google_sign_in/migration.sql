-- "Continue with Google": Google's permanent id for the person, set once they connect it.
ALTER TABLE "users" ADD COLUMN "googleId" TEXT;

CREATE UNIQUE INDEX "users_googleId_key" ON "users"("googleId");
