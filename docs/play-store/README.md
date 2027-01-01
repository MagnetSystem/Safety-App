# Publishing Sayaa on Google Play (`in.sayaa.app`)

Work through this from top to bottom. The answers match what the app does today. If the app starts collecting something
new, update this file and the privacy policy together.

At any time, see what is still missing:

```
cd member-app
npm run store:check
```

## 1. Only the owner can do these

| What | Why | How |
|---|---|---|
| **Play developer account, type Organization** | New *personal* accounts must first run a closed test with 12 people for 14 days in a row. Google also requires an organization account for medical apps, and Sayaa stores medical notes, so this is the safer choice. | [play.google.com/console](https://play.google.com/console), 25 USD once. Needs a D-U-N-S number, which can take days or weeks, so ask for it first. |
| **Firebase project** | Without it, no Android phone receives SOS alerts from the installed app. | Step 2 |
| **Company details** | The policy pages say "Magnet Systems", as on magnetsys.com. They should carry the registered name and a named grievance officer. | Step 4 |
| **Final addresses** | The API address is built into the app. If the test address stops working, every installed app stops working. | Step 4 |
| **Right to use the cat picture** | Google removes apps that use art without permission. | Keep proof of the licence or purchase. |
| **A lawyer's look at the terms and privacy policy** | They are a careful draft, not legal advice. Ask about people under 18 in particular: from 13 May 2027, India's data protection law (DPDP Act) also wants the parent's identity and age checked, which Sayaa does not do yet. | |

## 2. Push alerts (Firebase)

1. At [console.firebase.google.com](https://console.firebase.google.com), create a project and add an Android app with the package name `in.sayaa.app`.
2. Download `google-services.json` into `member-app/`.
3. In `member-app/app.json`, under `android`, add `"googleServicesFile": "./google-services.json"`.
4. In Firebase, open **Project settings → Service accounts → Generate new private key**. Upload that file at [expo.dev](https://expo.dev) under the project's **Credentials → Android → FCM V1 service account key**. Never put it in git.
5. Build again, then check on two real phones that an SOS from one reaches the other while the other app is closed.

## 3. The upload key

The key that signs releases is outside git, in `C:\Users\DELL\sayaa-release-key\`, with its passwords.

- **Copy that folder to a safe place now**, such as a password manager or an encrypted drive.
- Never send it by chat or email, and never add it to git.
- Keep **Play App Signing** on (the default). Then Google can replace a lost upload key.

`member-app/android-signing.properties` points to the key and is ignored by git. On another computer, copy both and correct `storeFile`.

## 4. Company details and addresses

1. In `admin-portal/public/privacy.html` and `terms.html`, check that "Magnet Systems" is the registered name (it may need "Private Limited" or similar), and replace "The Grievance Officer" with a person's name.
2. In `member-app/.env`, set the final `EXPO_PUBLIC_API_BASE_URL` and `EXPO_PUBLIC_POLICY_SITE`.
3. Run `npm run policy` in `member-app`. The app shows its own copy of the privacy policy and terms on first open, so people can read them without a connection. For an important change, also raise `POLICY_VERSION` in `member-app/src/constants/legal.ts`, which asks everyone to agree again.
4. Push to `main`, which updates the website, and open all three pages in a private browser window.

## 5. Build the file to upload

```
cd member-app
npm run store:check
npx expo prebuild -p android --no-install
cd android
.\gradlew.bat app:bundleRelease --max-workers=2
```

Upload `member-app/android/app/build/outputs/bundle/release/app-release.aab`. For every later upload, raise `android.versionCode` in `app.json` by 1.

**Put the server live first.** Sign-up in this version sends a date of birth, which an older server refuses.

Start with **Testing → Internal testing**, install it from Play on a real phone, and only then send it to production.

## 6. Store listing

Text is in this folder, within Google's limits.

| Field | File | Length |
|---|---|---|
| App name | `title.txt` | 26 of 30 |
| Short description | `short-description.txt` | 77 of 80 |
| Full description | `full-description.txt` | under 4,000 |
| Release notes | `release-notes.txt` | under 500 |
| App icon, 512 × 512 | `graphics/icon-512.png` | |
| Feature graphic, 1024 × 500 | `graphics/feature-graphic.png` | |
| Phone screenshots, 1080 × 1920 | `graphics/screenshot-1.png` onwards, in order | |
| All app screens, for designing new pictures | `graphics/app-screens/` | |

- **App or game:** App. **Free or paid:** Free. A free app can never become paid.
- **Category:** Lifestyle. Avoid *Medical* and *Social*, which bring extra rules that do not fit Sayaa.
- **Countries:** India only to start. The helplines are Indian numbers.
- **Default language:** English (India), en-IN.
- **Contact details:** support@magnetsys.com. Google shows it publicly.

## 7. App content (Policy → App content)

| Form | Answer |
|---|---|
| Privacy policy | `<policy site>/privacy` |
| Ads | No ads |
| App access | Some features are restricted. Add the logins from step 8. |
| Content rating | See below |
| Target audience | **13–15, 16–17 and 18 and over**. Not the groups under 13. See *People under 18* below. |
| Data safety | See below |
| Government apps | No |
| Financial features | None |
| Health apps | **Every app must complete this.** Choose *Emergency and first aid*, because the app stores optional blood group and medical notes for emergencies. It is not a medical device. |
| Advertising ID | The app does not use it. For children's data, Google does not allow it. |
| News | No |

**Content rating questionnaire:** category *All other app types*. No violence, sexual content, gambling or drugs. Users can communicate (**yes**): privately, between a member and their organization's safety team. Users can share their location with others (**yes**): with their safety team and trusted contacts during an SOS. No digital purchases.

### People under 18

Google says the 13–15 and 16–17 groups "may be considered to include children in some locales", and in India a child is anyone
under 18. So plan for the [Families policy](https://support.google.com/googleplay/android-developer/answer/9893335) to apply.
What the app does for it:

- It asks for the full date of birth before anything else, and never says which ages are let in (a *neutral age screen*).
- Under 13: no account. The page shows 112 and Childline 1098, and sign-up stays closed on that phone for a day.
- 13 to 17: can sign up alone. SOS, trusted contacts and helplines work straight away. Reports and medical details open after they
  join an organization and its owner or administrator records a parent's permission.
- Not covered: nobody confirms a parent's permission for a 13 to 17 year old who uses Sayaa alone. Ask the lawyer about this
  before 13 May 2027, when India's rule on parental consent starts.
- No ads, no analytics, no advertising ID, and no location in the background.

**If Google asks whether the store listing could appeal to children under 13:** answer honestly. The listing shows a cartoon
kitten, and Google can reject an app for "youthful animation or young characters" in its pictures when children under 13 are not
in its audience. If that happens, replace the kitten in the banner and screenshots, not the target audience.

### Data safety

- Collects or shares required data types: **Yes**
- Encrypted in transit: **Yes**
- Account creation: **Username and password**, and **OAuth** (Continue with Google)
- Delete account URL: `<policy site>/delete-account`
- Data can be deleted on request: **Yes**

For each type below choose *Collected*, not *Shared*, and *not* processed ephemerally. Google does not count service providers, or people the user chooses to send data to, as sharing.

The privacy policy says data may go to third-party companies "if required". These answers are right only while those companies
are the service providers it lists. Before data goes to any other company, name it in the policy and change the answer to *Shared*.
For under 18s, check Google's Families policy first.

| Data type | Required? | Purpose |
|---|---|---|
| Location → Approximate and Precise | Optional | App functionality |
| Personal info → Name | Required | App functionality, Account management |
| Personal info → Email address | Required | App functionality, Account management |
| Personal info → User IDs (member number) | Optional | App functionality, Account management |
| Personal info → Address (home, hostel, room) | Optional | App functionality |
| Personal info → Phone number (own, emergency contact's, and a parent's for under 18s) | Required | App functionality |
| Personal info → Other info (date of birth, emergency contact's name, department, course, job title; for under 18s, the parent's name) | Required | App functionality |
| Health and fitness → Health info | Optional | App functionality |
| Messages → Other in-app messages | Optional | App functionality |
| Photos and videos → Photos, Videos | Optional | App functionality |
| Files and docs | Optional | App functionality |
| App activity → Other user-generated content (reports) | Optional | App functionality |
| Device or other IDs (push token) | Required | App functionality |

**Not collected:** payment info, the phone's address book, calendar, SMS, call logs, audio recordings, browsing history, crash logs, analytics, advertising ID.

### Permissions, if Google asks

The app asks only for location while in use, and notifications. It has no background location, camera, microphone, storage or "display over other apps" permission. Photos come through Android's own picker, which shares only what the person selects.

> Sayaa is a personal safety app. When the user sends an SOS, it reads their precise location and sends it with the alert, so their organization's safety team and the trusted contacts they invited can find them. While the SOS screen stays open, the location updates every few seconds until the alert is closed. If the user allows it, their location is also added once when they send a safety report. Location is never read in the background.

## 8. Logins for Google's reviewers

Reviewers reject apps they cannot get into. On the **live** server, create an organization named `Play Review Demo` with one administrator and one member. Use made-up details, a date of birth over 18 for the member, and strong passwords used nowhere else. Do not put them in git. Then paste this in *App access* and fill in the logins:

> Member login: [email] / [password]
> Safety team login: [email] / [password]
>
> 1. Sign in as the member. If you see an introduction, press Skip.
> 2. On Home, slide the red bar to the right to send a test SOS. It only reaches this demo organization. No emergency service is contacted.
> 3. Press "Report an issue" to file a report. Follow it, and message the safety team, in My reports.
> 4. Sign in as the safety team to see the SOS and the report, and to reply.
> 5. New accounts ask for a date of birth. People aged 13 to 17 can use SOS on their own. For reports they join an organization, whose safety team confirms a parent's permission under Members.
> 6. Delete account: Profile → Privacy & data → Delete my account.

## 9. After launch

- **Small fixes without a new build:** GitHub → Actions → "Publish Member App update" → Run workflow. Pick `preview` first. A new permission, module, icon or splash screen always needs a new build, with a higher `version` in `app.json`.
- **Answer reports quickly.** The flag in a conversation emails the support address. Google expects abuse reports to be acted on.
- **App Store (iPhone):** the listing text can be reused, but Apple needs its own account (99 USD a year), screenshots and privacy answers.

## Where the rules come from

Checked on 24 December 2026, and the rules on age on 30 December 2026. Google changes these, so check again before submitting.

- [Account types](https://support.google.com/googleplay/android-developer/answer/13634885) and [testing for new personal accounts](https://support.google.com/googleplay/android-developer/answer/14151465)
- [Target Android version](https://support.google.com/googleplay/android-developer/answer/11926878): Android 16 (API 36). Sayaa already targets it.
- [Target audience](https://support.google.com/googleplay/android-developer/answer/9867159) and the [Families policy](https://support.google.com/googleplay/android-developer/answer/9893335)
- [App content forms](https://support.google.com/googleplay/android-developer/answer/9859455) and [Health apps form](https://support.google.com/googleplay/android-developer/answer/14738291)
- [Account deletion](https://support.google.com/googleplay/android-developer/answer/13327111) and [user-generated content](https://support.google.com/googleplay/android-developer/answer/9876937)
- [Graphics](https://support.google.com/googleplay/android-developer/answer/9866151)
