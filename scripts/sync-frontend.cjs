// The two stable branches can release independently. In the disposable CI
// checkout, align only the version of the local path dependency. Cargo still
// checks every registry version, checksum and dependency edge with --locked.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

/** Match Cargo's local package record, never a registry or Git dependency. */
function syncFrontend(lock, version) {
  const entries = lock.split(/(?=^\[\[package\]\]$)/m);
  const local = entries.filter(entry =>
    /^name = "landmark-frontend"$/m.test(entry) && !/^source = /m.test(entry));
  if (local.length !== 1 || !/^version = "[^"\r\n]+"$/m.test(local[0])) {
    throw new Error('Expected one local landmark-frontend entry in the server Cargo.lock');
  }
  const updated = local[0].replace(/^version = "[^"\r\n]+"$/m, `version = "${version}"`);
  return lock.replace(local[0], () => updated);
}

if (require.main === module) {
  const root = path.resolve(__dirname, '../..');
  // Read the version from the pinned compiler without resolving dependencies
  // or requiring any crates to have been downloaded on this runner.
  const metadata = JSON.parse(execFileSync('cargo',
    ['metadata', '--no-deps', '--offline', '--locked', '--format-version=1'],
    { cwd: path.join(root, 'compiler'), encoding: 'utf8' }));
  const frontend = metadata.packages.find(pkg => pkg.name === 'landmark-frontend');
  if (!frontend) throw new Error('Missing landmark-frontend in the pinned compiler');
  // Lockfile alignment must never disguise an older compiler in a release.
  const expected = require('../package.json').landmarkToolchain.frontend;
  if (frontend.version !== expected) {
    throw new Error(`Expected landmark-frontend ${expected}, found ${frontend.version}`);
  }
  const file = path.join(root, 'language-server', 'Cargo.lock');
  const lock = fs.readFileSync(file, 'utf8');
  const updated = syncFrontend(lock, frontend.version);
  if (updated !== lock) {
    fs.writeFileSync(file, updated);
    console.log(`Aligned local landmark-frontend with compiler ${frontend.version}`);
  }
}

module.exports = { syncFrontend };
