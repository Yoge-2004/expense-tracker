/**
 * Architectural guard preventing mismatched `@react-navigation/*` imports or
 * dependencies alongside `expo-router`.
 *
 * Expo Router v59 vendors its own internal React Navigation context, so adding
 * a separate `@react-navigation/native` package or importing directly from
 * `@react-navigation/*` causes a runtime `NavigationContainer` context mismatch
 * that TypeScript and unit tests otherwise miss.
 */
import fs from 'fs';
import path from 'path';

const MOBILE_ROOT = path.resolve(__dirname, '..');
const SOURCE_DIRS = [
  'app',
  'components',
  'hooks',
  'services',
  'context',
  'utils',
  'constants',
];
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const IMPORT_PATTERN =
  /(?:from\s+['"]@react-navigation\/[^'"]+['"]|require\(\s*['"]@react-navigation\/[^'"]+['"]\s*\))/g;

/**
 * Recursively collects source file paths under the given directory.
 *
 * @param dirPath Absolute directory path to walk.
 * @returns List of matching source file paths.
 */
function collectSourceFiles(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Navigation context architectural guard', () => {
  it('forbids direct @react-navigation/* imports in mobile source files', () => {
    const violations: string[] = [];
    for (const dir of SOURCE_DIRS) {
      const files = collectSourceFiles(path.join(MOBILE_ROOT, dir));
      for (const file of files) {
        const content = fs.readFileSync(file, 'utf8');
        const matches = content.match(IMPORT_PATTERN);
        if (matches) {
          const relPath = path.relative(MOBILE_ROOT, file);
          violations.push(`${relPath}: ${matches.join(', ')}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('forbids @react-navigation/* entries in mobile/package.json', () => {
    const pkgPath = path.join(MOBILE_ROOT, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const declared = [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
    ].filter((name) => name.startsWith('@react-navigation/'));
    expect(declared).toEqual([]);
  });

  it('forbids @react-navigation/* packages in mobile/package-lock.json', () => {
    const lockPath = path.join(MOBILE_ROOT, 'package-lock.json');
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as {
      packages?: Record<string, unknown>;
    };
    const installed = Object.keys(lock.packages ?? {}).filter((key) =>
      key.startsWith('node_modules/@react-navigation/'),
    );
    expect(installed).toEqual([]);
  });
});
