# Play Store launch checklist for the Sayaa app (`in.sayaa.app`)

This lists what to paste into Google Play Console. The answers match what the app does today. If the app starts
collecting something new, update this file and the privacy policy.

## 1. Links

| Play Console field | Value |
|---|---|
| Privacy policy | `https://<admin portal domain>/privacy` |
| Delete account URL (Data safety → Data deletion) | `https://<admin portal domain>/delete-account` |

Both pages are static files in `admin-portal/public/` and need no sign-in. Before you submit:

- Replace `[contact email]` in both files with a real support address.
- Use the final domain once it is live. The `workers.dev` address works until then.

## 2. Data safety form

**Overview questions**

- Does your app collect or share any of the required user data types? **Yes**
- Is all user data encrypted in transit? **Yes**
- Do you provide a way for users to request that their data is deleted? **Yes** (in-app, plus the URL above)

**Data types.** For each type, answer "Collected: Yes" and "Shared: No". Google does not count sending data to your own service providers, or to people the user chose (their organization, their trusted contacts), as "sharing".

| Data type | Optional? | Purposes |
|---|---|---|
| Location → **Precise location** | Optional (SOS works without it) | App functionality |
| Personal info → **Name** | Required | App functionality, Account management |
| Personal info → **Email address** | Required | App functionality, Account management |
| Personal info → **Phone number** | Optional | App functionality |
| Personal info → **User IDs** (member/ID number) | Optional | App functionality, Account management |
| Health and fitness → **Health info** (blood group, medical notes) | Optional | App functionality |
| Messages → **Other in-app messages** (report chat) | Optional | App functionality |
| Photos and videos → **Photos**, **Videos** (report attachments) | Optional | App functionality |
| Files and docs (report attachments) | Optional | App functionality |
| App activity → **Other user-generated content** (report text) | Optional | App functionality |
| Device or other IDs (push token) | Required | App functionality |

The following are **not collected**:

- financial info
- contacts (the address book is never read; trusted contacts join by invite code)
- calendar
- web history
- audio
- app activity analytics
- crash logs (no crash SDK is installed)
- advertising ID

Is data processed ephemerally? **No.**

## 3. Location permission declaration

The app asks only for **foreground** location (`ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`). It does **not** ask for `ACCESS_BACKGROUND_LOCATION`, so Play's background-location declaration and video are not needed.

If the console asks why the app needs location, paste this:

> Sayaa is a personal safety app. When the user presses SOS, the app reads their precise location and sends it with the alert, so their organization's safety team and the trusted contacts they invited can find them. While the SOS screen stays open, the location updates every few seconds until the alert is closed. Users can also attach their current location to a safety report. Location is never read in the background or at any other time.

## 4. Other Play Console items

- **Content rating:** answer the questionnaire. The app has user-generated content (reports and messages) that only the organization's safety team sees, and nothing is posted publicly.
- **Target audience:** 18+ unless organizations with minors will use it. If they will, read Google's Families policy first.
- **App access:** reviewers need a test login. Create a member account in a demo organization and put its email and password in *App access*.
- **News / health / financial features declarations:** none apply. Health info is optional emergency data, so this is not a health app.

## 5. App updates (OTA)

- A push to `main` no longer updates installed apps.
- To publish JavaScript changes, start **GitHub → Actions → "Publish Member App update" → Run workflow**.
- Pick `preview` to test first, or `production`.
- Native changes, such as a new module, config plugin or permission, need a new store build. Bump `version` in `app.json` first. `runtimeVersion` follows the app version, so older installs safely ignore updates they cannot run.
