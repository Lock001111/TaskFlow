import fs from 'node:fs';
import path from 'node:path';

function cleanVersion(raw) {
  return String(raw || '')
    .replace(/[\r\n]/g, '')
    .trim()
    .replace(/^[vV]/, '')
    .split(/[-+]/)[0]
    .trim();
}

function compareSemver(a, b) {
  const pa = cleanVersion(a)
    .split('.')
    .map((n) => Number.parseInt(n.replace(/[^0-9]/g, ''), 10) || 0);
  const pb = cleanVersion(b)
    .split('.')
    .map((n) => Number.parseInt(n.replace(/[^0-9]/g, ''), 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const pkgVer = cleanVersion(pkg.version);
const overrideVer = cleanVersion(process.env.APP_VERSION_OVERRIDE);
const latestTagVer = cleanVersion(process.env.LATEST_TAG);

let ver = pkgVer;
if (overrideVer && /^\d+\.\d+\.\d+$/.test(overrideVer)) {
  ver = overrideVer;
} else if (latestTagVer && /^\d+\.\d+\.\d+$/.test(latestTagVer)) {
  ver = compareSemver(latestTagVer, pkgVer) > 0 ? latestTagVer : pkgVer;
}

if (!ver || !/^\d+\.\d+\.\d+$/.test(ver)) {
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
  const repo = String(process.env.GITHUB_REPOSITORY || '').replace(/[\r\n]/g, '').trim();
  const lines = [
    `APP_VER=${ver}`,
    `VITE_APP_VERSION=${ver}`,
    repo ? `VITE_GITHUB_REPO=${repo}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  fs.appendFileSync(process.env.GITHUB_ENV, `${lines}\n`, 'utf8');
}

console.log(`[sync-tauri-version] Synced version v${ver}`);
