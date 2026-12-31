// Validate the release checkout transformation without modifying either repo.
const test = require('node:test');
const assert = require('node:assert/strict');
const { syncFrontend } = require('../scripts/sync-frontend.cjs');

const frontend = '[[package]]\nname = "landmark-frontend"\nversion = "0.1.0"\n';
const registry = frontend + 'source = "registry+example"\nchecksum = "keep"\n';
const server = '[[package]]\nname = "landmark-language-server"\nversion = "0.1.0"\n';

test('only the path dependency version changes, even with Windows line endings', () => {
  for (const eol of ['\n', '\r\n']) {
    const lock = version => [
      'version = 4\n', registry, frontend.replace('0.1.0', version),
      'dependencies = [\n "serde",\n]\n', server
    ].join('\n').replaceAll('\n', eol);
    const aligned = syncFrontend(lock('0.1.0'), '0.1.1');
    assert.equal(aligned, lock('0.1.1'));
    assert.equal(syncFrontend(aligned, '0.1.1'), aligned);
  }
});

test('missing and ambiguous local dependencies stop packaging', () => {
  for (const lock of [server, registry, frontend + frontend]) {
    assert.throws(() => syncFrontend(lock, '0.1.1'), /Expected one local/);
  }
});
