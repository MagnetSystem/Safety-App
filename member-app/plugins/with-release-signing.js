// Signs release builds with Sayaa's upload key. The android/ folder is generated, so the
// signing setup is added again on every `expo prebuild`.
// The key and its passwords stay out of git: member-app/android-signing.properties holds
//   storeFile=C:/path/to/upload-key.jks
//   storePassword=...
//   keyAlias=...
//   keyPassword=...
// Without that file a release build stops, instead of being signed with the public debug key.
const { withAppBuildGradle } = require('expo/config-plugins');

const LOAD = `
// Added by plugins/with-release-signing.js
def uploadKeyFile = new File(rootDir.parentFile, 'android-signing.properties')
def uploadKey = new Properties()
if (uploadKeyFile.exists()) { uploadKeyFile.withInputStream { uploadKey.load(it) } }
gradle.taskGraph.whenReady { graph ->
    if (!uploadKeyFile.exists() && graph.allTasks.any { it.path in [':app:bundleRelease', ':app:assembleRelease'] }) {
        throw new GradleException("Missing member-app/android-signing.properties. See docs/play-store/README.md, step 3.")
    }
}

android {`;

const CONFIG = `    signingConfigs {
        if (uploadKeyFile.exists()) {
            release {
                storeFile file(uploadKey['storeFile'])
                storePassword uploadKey['storePassword']
                keyAlias uploadKey['keyAlias']
                keyPassword uploadKey['keyPassword']
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let gradle = cfg.modResults.contents;
    if (gradle.includes('with-release-signing.js')) return cfg;
    const swap = (from, to) => {
      if (!from.test(gradle)) throw new Error(`with-release-signing could not find ${from} in build.gradle`);
      gradle = gradle.replace(from, () => to);
    };
    swap(/\nandroid \{/, LOAD);
    swap(/ {4}signingConfigs \{/, CONFIG);
    swap(/(release \{\s*\/\/ Caution![^\n]*\n[^\n]*\n\s*)signingConfig signingConfigs\.debug/,
      `release {\n            signingConfig uploadKeyFile.exists() ? signingConfigs.release : null`);
    cfg.modResults.contents = gradle;
    return cfg;
  });
};
