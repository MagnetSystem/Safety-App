# Deployment

| Piece | Host | URL |
|-------|------|-----|
| Backend API | Hostinger KVM 2 VPS, deployed by Coolify (`backend/Dockerfile`) | `https://api.sayaa.in/api` |
| PostgreSQL 17 + Redis | Same VPS, Coolify-managed, private (no public ports) | internal only |
| Evidence files + DB backups | Cloudflare R2 (S3-compatible) | private buckets |
| Admin portal | Cloudflare Workers static assets (Git-connected, builds on push to `main`) | `https://admin.sayaa.in` |
| Member app | Google Play (built locally) | — |

Until DNS for `sayaa.in` is live, Coolify is reached at `http://<VPS_IP>:8000`.

---

## 1. One-time: create the app database role

Coolify's Postgres user is a **superuser**, and superusers ignore row-level security.
The schema relies on RLS (`FORCE ROW LEVEL SECURITY`) for tenant isolation, so the API
must connect as a normal role that owns the schema. Do this **before the first deploy**.

Coolify → `safety-postgres` → **Terminal** → run `psql -U "$POSTGRES_USER" -d postgres`, then:

```sql
CREATE ROLE sayaa_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
\password sayaa_app
CREATE DATABASE sayaa OWNER sayaa_app;
```

(`\password` prompts without echoing, so the password stays out of the shell history.)
The default `postgres` database is left for admin use; the app lives in `sayaa`.

The app's `DATABASE_URL` is the Coolify **internal** Postgres URL with the user, password and
database swapped:

```
postgres://sayaa_app:<password>@<internal-host>:5432/sayaa?schema=public
```

Check: `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'sayaa_app';` → `f | f`.

---

## 2. Cloudflare R2

1. Cloudflare → **R2** → create buckets `sayaa-evidence` and `sayaa-db-backups`.
2. R2 → **Manage API tokens** → create a token with **Object Read & Write**, scoped to those
   two buckets. Note the Access Key ID, Secret Access Key, and the S3 endpoint
   (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`).
3. Only if the member app is used **on the web**: add a CORS rule on `sayaa-evidence`
   allowing `PUT`/`GET` from the web origin with headers `Content-Type`, `x-upsert`.
   Native Android/iOS uploads don't need CORS.

---

## 3. Backend in Coolify

Project `sayaa` → **+ New → Application** → GitHub repo, branch `main`.

| Setting | Value |
|---------|-------|
| Build pack | **Dockerfile** |
| Base directory | `/backend` |
| Ports exposes | `3000` |
| Domain | `https://api.sayaa.in` (once DNS is live) |
| Health check path | `/api/health` |

Leave the **pre-deployment command empty**. Coolify runs it inside the *old* container, so it
can't apply new migrations. Instead the container runs `prisma migrate deploy` on start
(see `backend/Dockerfile`); if a migration fails the new container never becomes healthy and
Coolify keeps the old version running.

### Environment variables

| Key | Value |
|-----|-------|
| `NODE_ENV` | `production` |
| `PORT` | `3000` |
| `DATABASE_URL` | `sayaa_app` URL from step 1 |
| `DIRECT_URL` | same as `DATABASE_URL` |
| `DATABASE_POOL_SIZE` | optional, default `20` DB connections per API container; keep containers × pool under Postgres `max_connections` (100) |
| `SOS_ESCALATION_DISABLED` | optional; set to `true` to stop the SOS escalation job (re-alerts staff and trusted contacts 2 and 5 minutes after an SOS nobody has answered). Leave unset in production |
| `REDIS_URL` | `safety-redis` **internal** URL |
| `JWT_ACCESS_SECRET` | `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"` |
| `JWT_REFRESH_SECRET` | run it again (different value) |
| `CORS_ORIGINS` | `https://admin.sayaa.in` (comma-separated, no trailing slash) |
| `S3_ENDPOINT` | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` |
| `S3_REGION` | `auto` |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | R2 token from step 2 |
| `S3_EVIDENCE_BUCKET` | `sayaa-evidence` |
| `ADMIN_PORTAL_URL` | `https://admin.sayaa.in` |
| `RESEND_API_KEY` | Resend → API Keys → "Sending access" key for `sayaa.in`. Without it no password-reset or support email is sent |
| `MAIL_FROM` | `Sayaa <no-reply@sayaa.in>` (the domain must be verified in Resend) |
| `SUPPORT_EMAIL` | optional, default `support@magnetsys.com`; where "Contact support" messages go |
| `SEED_SUPER_ADMIN_EMAIL` / `SEED_SUPER_ADMIN_PASSWORD` | for the one-time seed below |

### First deploy

1. **Deploy**, then open `https://api.sayaa.in/api/health` (or check the Coolify logs) →
   `{"status":"ok","database":"ok","redis":"ok",...}`.
2. Seed the super-admin once: application → **Terminal** → `npm run seed:prod`.
   This creates only the super-admin and the built-in organization types — no demo data.
   Re-running it is safe (an existing super-admin keeps its password).
3. Remove `SEED_SUPER_ADMIN_PASSWORD` from the env vars and change the password after first login.

`npm run reset:prod` deletes **every** organization, member, incident and non-super-admin user.
Use it only to clear test data before real customers are on the platform.

Never run `prisma db seed` / `prisma/seed.ts` against production: it is the local demo seed
(sample organizations and logins with the shared password `ChangeMe123!`).

---

## 4. Admin portal on Cloudflare (Workers static assets)

Cloudflare → **Workers & Pages → Create → Import a repository** → repo, branch `main`.
`admin-portal/wrangler.jsonc` does the rest: it runs `npm run build` and uploads only `dist/`,
with SPA fallback so `/login` etc. serve `index.html`.

| Setting | Value |
|---------|-------|
| Root directory (path) | `admin-portal` |
| Build command | *(empty: wrangler.jsonc builds)* |
| Deploy command | `npx wrangler deploy` |
| **Build** variable `VITE_API_BASE_URL` | `https://<api host>/api` |
| **Build** variable `NODE_VERSION` | `22` |

`VITE_*` values are baked in at build time, so set them under **Settings → Build → Variables
and secrets** (not the runtime "Variables and Secrets"), then **retry the build**.
Security headers come from `admin-portal/public/_headers`.

The page is HTTPS, so the API must be HTTPS too, or the browser blocks every request.
Add the `*.workers.dev` address (and later `https://admin.sayaa.in`) to the backend's `CORS_ORIGINS`.
Custom domain: Worker → **Settings → Domains & Routes** → `admin.sayaa.in`.

---

## 5. Backups

`safety-postgres` → **Backups** → add the `sayaa-db-backups` R2 bucket as an S3 destination
(Coolify → Settings → S3 Storages), schedule daily, and **test a restore once**.

---

## Not migrated yet

- Member app needs `android.package` and a real name in `app.json` before the first Play upload.
