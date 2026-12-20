import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const overrideVer = String(process.env.APP_VERSION_OVERRIDE || '')
  .trim()
  .replace(/^[vV]/, '');
const ver = overrideVer || String(pkg.version || '').trim();

if (!ver || !/^\d+\.\d+\.\d+/.test(ver)) {
  throw new Error(`Versi aplikasi tidak valid: "${ver}"`);
}

const confPath = path.join(root, 'src-tauri', 'tauri.conf.json');
if (fs.existsSync(confPath)) {
  const conf = JSON.parse(fs.readFileSync(confPath, 'utf8'));
  conf.version = ver;
  fs.writeFileSync(confPath, `${JSON.stringify(conf, null, 2)}\n`, 'utf8');
}

const cargoPath = path.join(root, 'src-tauri', 'Cargo.toml');
if (fs.existsSync(cargoPath)) {
  const cargo = fs.readFileSync(cargoPath, 'utf8');
  const nextCargo = cargo.replace(
    /(\[package\][\s\S]*?^version\s*=\s*")([^"]+)(")/m,
    `$1${ver}$3`
  );
  if (nextCargo !== cargo) {
    fs.writeFileSync(cargoPath, nextCargo, 'utf8');
  }
}

if (process.env.GITHUB_ENV) {
  const lines = [
    `APP_VER=${ver}`,
    `VITE_APP_VERSION=${ver}`,
    process.env.GITHUB_REPOSITORY ? `VITE_GITHUB_REPO=${process.env.GITHUB_REPOSITORY}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  fs.appendFileSync(process.env.GITHUB_ENV, `${lines}\n`, 'utf8');
}

console.log(`[sync-tauri-version] Synced version v${ver}`);
