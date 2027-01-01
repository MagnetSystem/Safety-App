// Lists what is still missing before a Play Store build. Run with: npm run store:check
const fs = require('fs');
const path = require('path');

const app = path.join(__dirname, '..');
const read = (...parts) => { try { return fs.readFileSync(path.join(app, ...parts), 'utf8'); } catch { return ''; } };
const env = Object.fromEntries([...read('.env').matchAll(/^([A-Z_]+)=(.*)$/gm)].map(([, key, value]) => [key, value.trim()]));
const { android } = JSON.parse(read('app.json')).expo;
const pages = ['privacy', 'terms', 'delete-account'].filter((page) => /class="todo"/.test(read('..', 'admin-portal', 'public', `${page}.html`)));
const signing = read('android-signing.properties');
const keyFile = signing.match(/^storeFile=(.+)$/m)?.[1].trim();

const checks = [
  ['A public support email is set (EXPO_PUBLIC_SUPPORT_EMAIL in .env)', /\S+@\S+\.\S+/.test(env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '')],
  [`The policy pages have no blanks${pages.length ? ` (still in: ${pages.join(', ')})` : ''}`, pages.length === 0],
  ['The policy text in the app is the same as on the website (if not: npm run policy)', require('./policy-text').isCurrent()],
  ['The API uses its final address, not the sslip.io test one', !!env.EXPO_PUBLIC_API_BASE_URL && !/sslip\.io|localhost|http:/.test(env.EXPO_PUBLIC_API_BASE_URL)],
  ['The policy pages use their final address, not workers.dev', !!env.EXPO_PUBLIC_POLICY_SITE && !/workers\.dev/.test(env.EXPO_PUBLIC_POLICY_SITE)],
  ['Firebase is set up, so SOS alerts reach Android phones (googleServicesFile in app.json)', !!android.googleServicesFile && fs.existsSync(path.join(app, android.googleServicesFile))],
  ['The upload key is on this computer', !!keyFile && fs.existsSync(keyFile)],
  // .env.local wins over .env, so a leftover test address would end up in the store build.
  ['.env.local does not replace any address', !/^EXPO_PUBLIC_/m.test(read('.env.local'))],
];

for (const [label, ok] of checks) console.log(`${ok ? 'OK     ' : 'MISSING'}  ${label}`);
const missing = checks.filter(([, ok]) => !ok).length;
console.log(missing ? `\n${missing} left before you can publish. See docs/play-store/README.md.` : '\nReady for a store build.');
process.exitCode = missing ? 1 : 0;
