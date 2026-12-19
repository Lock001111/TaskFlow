import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const PKG_PATH = path.join(ROOT_DIR, 'package.json');
const HASH_PATH = path.join(ROOT_DIR, 'android', '.apk-native-hash');
const TYPES_PATH = path.join(ROOT_DIR, 'src', 'types', 'taskflow.ts');
const VITE_CFG_PATH = path.join(ROOT_DIR, 'vite.config.ts');

const EXCLUDED_REL_PATHS = new Set([
  'android/app/src/main/res/xml/config.xml',
  'android/.apk-native-hash',
]);

const NATIVE_ROOT_FILES = [
  'capacitor.config.ts',
  'android/build.gradle',
  'android/variables.gradle',
  'android/settings.gradle',
  'android/gradle.properties',
  'android/app/build.gradle',
  'android/app/proguard-rules.pro',
  'android/app/src/main/AndroidManifest.xml',
];

const NATIVE_DIRS = [
  'android/app/src/main/java',
  'android/app/src/main/res',
];

function walkDir(relDir, out = []) {
  const absDir = path.join(ROOT_DIR, relDir);
  if (!fs.existsSync(absDir)) return out;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const childRel = path.posix.join(relDir, entry.name);
    if (EXCLUDED_REL_PATHS.has(childRel)) continue;
    if (entry.isDirectory()) {
      walkDir(childRel, out);
    } else if (entry.isFile()) {
      out.push(childRel);
    }
  }
  return out;
}

function computeNativeFingerprint(pkg) {
  const hash = crypto.createHash('sha256');
  const files = new Set();

  for (const rel of NATIVE_ROOT_FILES) {
    if (fs.existsSync(path.join(ROOT_DIR, rel))) {
      files.add(rel);
    }
  }
  for (const dir of NATIVE_DIRS) {
    for (const rel of walkDir(dir)) {
      files.add(rel);
    }
  }

  const TEXT_EXTS = new Set(['.java', '.kt', '.xml', '.gradle', '.pro', '.properties', '.ts', '.js', '.mjs', '.json', '.txt', '.md']);
  const sortedFiles = Array.from(files).sort();
  for (const rel of sortedFiles) {
    const abs = path.join(ROOT_DIR, rel);
    const ext = path.extname(rel).toLowerCase();
    hash.update(`FILE:${rel}\n`);
    if (TEXT_EXTS.has(ext)) {
      const normalized = fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n');
      hash.update(normalized, 'utf8');
    } else {
      hash.update(fs.readFileSync(abs));
    }
    hash.update('\n');
  }

  const nativeDeps = {};
  for (const section of ['dependencies', 'devDependencies']) {
    const deps = pkg[section] || {};
    for (const key of Object.keys(deps).sort()) {
      if (
        key.startsWith('@capacitor/') ||
        key.startsWith('@capgo/') ||
        key.startsWith('cordova-')
      ) {
        nativeDeps[`${section}:${key}`] = deps[key];
      }
    }
  }
  hash.update(`NATIVE_DEPS:${JSON.stringify(nativeDeps)}\n`);

  return hash.digest('hex');
}

function bumpPatchVersion(version) {
  const parts = String(version || '1.0.0')
    .trim()
    .split('.')
    .map((p) => Number.parseInt(p.replace(/[^0-9]/g, ''), 10) || 0);
  const major = parts[0] ?? 1;
  const minor = parts[1] ?? 0;
  const patch = (parts[2] ?? 0) + 1;
  return `${major}.${minor}.${patch}`;
}

function computeVersionCode(version) {
  const parts = String(version || '1.0.0')
    .trim()
    .split('.')
    .map((p) => Number.parseInt(p.replace(/[^0-9]/g, ''), 10) || 0);
  const major = parts[0] ?? 1;
  const minor = parts[1] ?? 0;
  const patch = parts[2] ?? 0;
  return major * 10000000 + minor * 100000 + patch * 1000;
}

function syncFallbackFiles(newVersion) {
  if (fs.existsSync(TYPES_PATH)) {
    const prev = fs.readFileSync(TYPES_PATH, 'utf8');
    const next = prev.replace(
      /(export const APP_VERSION =[\s\S]*?\|\|\s*')([^']+)(';)/,
      `$1${newVersion}$3`
    );
    if (next !== prev) {
      fs.writeFileSync(TYPES_PATH, next, 'utf8');
    }
  }

  if (fs.existsSync(VITE_CFG_PATH)) {
    const prev = fs.readFileSync(VITE_CFG_PATH, 'utf8');
    const next = prev.replace(
      /(const appVersion = process\.env\.VITE_APP_VERSION\?\.trim\(\) \|\| pkg\.version \|\| ')([^']+)(';)/,
      `$1${newVersion}$3`
    );
    if (next !== prev) {
      fs.writeFileSync(VITE_CFG_PATH, next, 'utf8');
    }
  }

  const tauriConfPath = path.join(ROOT_DIR, 'src-tauri', 'tauri.conf.json');
  if (fs.existsSync(tauriConfPath)) {
    const raw = fs.readFileSync(tauriConfPath, 'utf8');
    const next = raw.replace(/("version"\s*:\s*")([^"]+)(")/, `$1${newVersion}$3`);
    if (next !== raw) {
      fs.writeFileSync(tauriConfPath, next, 'utf8');
    }
  }

  const cargoTomlPath = path.join(ROOT_DIR, 'src-tauri', 'Cargo.toml');
  if (fs.existsSync(cargoTomlPath)) {
    const raw = fs.readFileSync(cargoTomlPath, 'utf8');
    const next = raw.replace(/(\[package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m, `$1${newVersion}$3`);
    if (next !== raw) {
      fs.writeFileSync(cargoTomlPath, next, 'utf8');
    }
  }
}

function main() {
  const args = new Set(process.argv.slice(2));
  const forceBump = args.has('--force');
  const syncHashOnly = args.has('--sync-hash');

  const pkgRaw = fs.readFileSync(PKG_PATH, 'utf8');
  const pkg = JSON.parse(pkgRaw);
  const currentVersion = String(pkg.version || '1.2.2').trim();
  const currentHash = computeNativeFingerprint(pkg);
  const previousHash = fs.existsSync(HASH_PATH)
    ? fs.readFileSync(HASH_PATH, 'utf8').trim()
    : '';

  const nativeChanged = previousHash !== currentHash;

  if (syncHashOnly) {
    fs.writeFileSync(HASH_PATH, `${currentHash}\n`, 'utf8');
    syncFallbackFiles(currentVersion);
    console.log(
      `[auto-version-apk] Synced hash for v${currentVersion} (versionCode ${computeVersionCode(currentVersion)}).`
    );
    return;
  }

  if (forceBump || nativeChanged) {
    const nextVersion = bumpPatchVersion(currentVersion);
    pkg.version = nextVersion;
    fs.writeFileSync(PKG_PATH, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
    fs.writeFileSync(HASH_PATH, `${currentHash}\n`, 'utf8');
    syncFallbackFiles(nextVersion);
    const reason = forceBump ? 'forced' : previousHash ? 'native Android change detected' : 'initial APK fingerprint';
    console.log(
      `[auto-version-apk] Bumped APK version ${currentVersion} -> ${nextVersion} (versionCode ${computeVersionCode(nextVersion)}) [${reason}].`
    );
  } else {
    console.log(
      `[auto-version-apk] Native Android files unchanged; keeping v${currentVersion} (versionCode ${computeVersionCode(currentVersion)}).`
    );
  }
}

main();
