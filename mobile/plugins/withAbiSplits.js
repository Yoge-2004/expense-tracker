/**
 * @file withAbiSplits.js
 * @description Expo config plugin enabling Android APK ABI splits (arm64-v8a, armeabi-v7a, x86, x86_64,
 * plus universal fallback) and copying every signed release split APK into ABI_APK_OUT_DIR when set
 * so CI can publish all architecture-specific APKs alongside the universal fallback.
 */
const { withAppBuildGradle } = require('@expo/config-plugins');

const MARKER = '// @withAbiSplits';

const ABI_SPLITS_BLOCK = `
    ${MARKER}
    splits {
        abi {
            enable true
            reset()
            include "armeabi-v7a", "arm64-v8a", "x86", "x86_64"
            universalApk true
        }
    }
`;

const ABI_COPY_TASK_BLOCK = `
${MARKER}-copy
afterEvaluate {
    def abiOutDirPath = System.getenv("ABI_APK_OUT_DIR")
    if (abiOutDirPath != null && !abiOutDirPath.trim().isEmpty()) {
        tasks.matching { it.name == "assembleRelease" || it.name == "packageRelease" }.all { task ->
            task.doLast {
                def outDir = new File(abiOutDirPath.trim())
                outDir.mkdirs()
                def apkDir = new File(buildDir, "outputs/apk/release")
                if (!apkDir.exists()) return
                apkDir.listFiles().each { f ->
                    if (!f.name.endsWith(".apk")) return
                    def targetName = null
                    if (f.name.contains("arm64-v8a")) {
                        targetName = "expense-tracker-arm64-v8a.apk"
                    } else if (f.name.contains("armeabi-v7a")) {
                        targetName = "expense-tracker-armeabi-v7a.apk"
                    } else if (f.name.contains("x86_64")) {
                        targetName = "expense-tracker-x86_64.apk"
                    } else if (f.name.contains("x86")) {
                        targetName = "expense-tracker-x86.apk"
                    } else if (f.name.contains("universal") || f.name == "app-release.apk") {
                        targetName = "expense-tracker.apk"
                    }
                    if (targetName != null) {
                        copy {
                            from f
                            into outDir
                            rename { targetName }
                        }
                    }
                }
            }
        }
    }
}
`;

/**
 * Injects Gradle ABI split configuration and optional CI export hook into android/app/build.gradle.
 * @param {import('@expo/config-plugins').ExpoConfig} config
 */
function withAbiSplits(config) {
  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;
    if (contents.includes(MARKER)) {
      return mod;
    }

    const androidBlockMatch = contents.match(/android\s*\{/);
    if (androidBlockMatch && androidBlockMatch.index !== undefined) {
      const insertAt = androidBlockMatch.index + androidBlockMatch[0].length;
      contents = contents.slice(0, insertAt) + ABI_SPLITS_BLOCK + contents.slice(insertAt);
    }

    contents = contents + '\n' + ABI_COPY_TASK_BLOCK;
    mod.modResults.contents = contents;
    return mod;
  });
}

module.exports = withAbiSplits;
