// Exercise the real shell invocation with private startup files. Never depend
// on the developer's exported variables or installed SDK for these tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { installation } = require('../src/installation');

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'landmark sdk ')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'Landmark');
  fs.mkdirSync(path.join(home, 'std'), { recursive: true });
  fs.writeFileSync(path.join(home, 'std', 'std.lmk'), '');
  const env = { HOME: root, PATH: '', SHELL: '/missing/zsh' };
  return { root, home, env };
}

test('explicit installation wins and invalid settings give actionable errors', async t => {
  const { root, home, env } = fixture(t);
  env.LMK_HOME = root;
  assert.equal((await installation(home, env)).home, home);
  env.LMK_HOME = home;
  assert.equal((await installation('', env)).home, home);
  await assert.rejects(installation('relative', env), /landmark.home/);
  await assert.rejects(installation(root, env), /landmark.home/);
});

test('GUI launch recovers .zshrc with spaces, noisy startup and a changed SDK', {
  skip: !fs.existsSync('/bin/zsh')
}, async t => {
  const { root, home, env } = fixture(t);
  Object.assign(env, { SHELL: '/bin/zsh', ZDOTDIR: root, PATH: '/usr/bin:/bin' });
  fs.writeFileSync(path.join(root, '.zshrc'),
    'echo welcome\nexport LMK_HOME="$HOME/Landmark"\nexport LMK_LIB="$HOME/custom packages"\n');
  assert.deepEqual(await installation('', env), { home, lib: path.join(root, 'custom packages') });
  assert.equal(env.LMK_HOME, undefined);
  env.LMK_HOME = 'relative';
  assert.equal((await installation('', env)).home, home);
  fs.writeFileSync(path.join(root, '.zshrc'), 'exit 1\n');
  assert.equal((await installation('', env)).home, undefined);
});

test('CLI fallback follows symlinks without executing the compiler', {
  skip: process.platform === 'win32'
}, async t => {
  const { root, home, env } = fixture(t);
  fs.mkdirSync(path.join(home, 'bin'));
  fs.writeFileSync(path.join(home, 'bin', 'lmc'), '#!/bin/sh\nexit 1\n');
  fs.symlinkSync(path.join(home, 'bin', 'lmc'), path.join(root, 'lmc'));
  env.PATH = root;
  assert.equal((await installation('', env)).home, home);
  fs.renameSync(path.join(home, 'std', 'std.lmk'), path.join(home, 'std', 'core.lmk'));
  assert.equal((await installation('', env)).home, home);
  env.PATH = '.';
  assert.equal((await installation('', env)).home, undefined);
});
