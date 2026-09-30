-- Retire feature settings without deleting accounts, links, or historical alerts.
UPDATE "organization_types"
SET "features" = "features" - 'guardianAlerts',
    "blurb" = replace(replace(replace("blurb",
      ' Guardian alerts stay on.', ''),
      ' Guardian alerts are off by default.', ''),
      'Guardian alerts and bulk signup are on.', 'Bulk signup is available.')
WHERE "features" ? 'guardianAlerts' OR "blurb" LIKE '%Guardian alerts%';

UPDATE "organizations"
SET "settings" = jsonb_set("settings", '{features}', ("settings"->'features') - 'guardianAlerts')
WHERE jsonb_typeof("settings"->'features') = 'object'
  AND ("settings"->'features') ? 'guardianAlerts';
