// Adds an Android app shortcut "SOS": long-press the Sayaa icon, or drag it onto the
// home screen as its own icon. It opens studentapp://sos (app/sos.tsx), a slide-to-send
// screen, so a stray tap never sends an alert by itself.
// There is no official Expo SDK 57 module for Android shortcuts, so this is a small
// local config plugin; it re-applies on every `expo prebuild`.
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, withStringsXml, AndroidConfig } = require('expo/config-plugins');

const SHORTCUTS_XML = (pkg, scheme) => `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
  <shortcut
    android:shortcutId="sos"
    android:enabled="true"
    android:icon="@drawable/shortcut_sos"
    android:shortcutShortLabel="@string/shortcut_sos_short"
    android:shortcutLongLabel="@string/shortcut_sos_long">
    <intent
      android:action="android.intent.action.VIEW"
      android:targetPackage="${pkg}"
      android:targetClass="${pkg}.MainActivity"
      android:data="${scheme}://sos" />
  </shortcut>
</shortcuts>
`;

// Red circle with a white exclamation mark, as a vector so it is sharp at every density.
const ICON_XML = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="48dp" android:height="48dp" android:viewportWidth="48" android:viewportHeight="48">
  <path android:fillColor="#D92D20" android:pathData="M24,2a22,22 0 1,0 0.01,0z"/>
  <path android:fillColor="#FFFFFF" android:pathData="M24,11l2.2,0l0,15l-4.4,0l0,-15z M24,30a2.6,2.6 0 1,0 0.01,0z"/>
</vector>
`;

const STRINGS = { shortcut_sos_short: 'SOS', shortcut_sos_long: 'Send SOS' };

function withSosShortcutFiles(config) {
  return withDangerousMod(config, ['android', async (cfg) => {
    const pkg = cfg.android?.package;
    const scheme = Array.isArray(cfg.scheme) ? cfg.scheme[0] : cfg.scheme;
    if (!pkg || !scheme) throw new Error('with-sos-shortcut needs android.package and scheme in app.json');
    const res = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res');
    fs.mkdirSync(path.join(res, 'xml'), { recursive: true });
    fs.mkdirSync(path.join(res, 'drawable'), { recursive: true });
    fs.writeFileSync(path.join(res, 'xml/shortcuts.xml'), SHORTCUTS_XML(pkg, scheme));
    fs.writeFileSync(path.join(res, 'drawable/shortcut_sos.xml'), ICON_XML);
    return cfg;
  }]);
}

function withSosShortcutManifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    activity['meta-data'] = (activity['meta-data'] ?? []).filter((m) => m.$['android:name'] !== 'android.app.shortcuts');
    activity['meta-data'].push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/shortcuts' } });
    return cfg;
  });
}

module.exports = function withSosShortcut(config) {
  config = withSosShortcutFiles(config);
  config = withSosShortcutManifest(config);
  return withStringsXml(config, (cfg) => {
    for (const [name, value] of Object.entries(STRINGS)) {
      cfg.modResults = AndroidConfig.Strings.setStringItem([{ $: { name, translatable: 'false' }, _: value }], cfg.modResults);
    }
    return cfg;
  });
};
