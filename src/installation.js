// Resolve the SDK on the extension host, including remote hosts. Neither
// workspace files nor project commands participate in installation discovery.
const { execFile } = require('node:child_process');
const { stat, realpath } = require('node:fs/promises');
const { homedir, userInfo } = require('node:os');
const { delimiter, dirname, isAbsolute, join, normalize } = require('node:path');
const { promisify } = require('node:util');

async function isFile(path) {
  try { return (await stat(path)).isFile(); } catch { return false; }
}

// A reduced installation may provide only the core prelude.
async function installed(home) {
  return !!home && isAbsolute(home) &&
    (await isFile(join(home, 'std', 'std.lmk')) || await isFile(join(home, 'std', 'core.lmk')));
}

// GUI launches may omit exports from .zshrc or .bashrc. Use a fixed
// command in the user's home directory, never a project-provided command.
// Only the delimited paths are consumed. Shell banners and errors are private.
async function loginEnvironment(env) {
  if (process.platform === 'win32') return {};
  try {
    const shell = env.SHELL || userInfo().shell;
    if (!shell || !isAbsolute(shell) || !/\/(?:zsh|bash|sh|fish|ksh)$/.test(shell)) return {};
    const command = String.raw`printf '\000LMK_SDK\000%s\000%s\000' "$LMK_HOME" "$LMK_LIB"`;
    const { stdout } = await promisify(execFile)(shell, ['-ilc', command], {
      cwd: env.HOME || homedir(), env, timeout: 5000, killSignal: 'SIGKILL',
      maxBuffer: 256 * 1024, encoding: 'utf8'
    });
    const parts = stdout.split('\0LMK_SDK\0').pop().split('\0');
    if (parts.length >= 3 && stdout.includes('\0LMK_SDK\0')) {
      return { LMK_HOME: parts[0], LMK_LIB: parts[1] };
    }
  } catch { /* Missing or unavailable shell. Continue with the installed CLI. */ }
  return {};
}

// Follow symlinks to an installed bin/lmc without executing any PATH entry.
async function cliHome(env) {
  for (const dir of (env.PATH || '').split(delimiter)) {
    if (!isAbsolute(dir)) continue;
    const file = join(dir, process.platform === 'win32' ? 'lmc.exe' : 'lmc');
    if (!await isFile(file)) continue;
    try {
      const root = dirname(dirname(await realpath(file)));
      if (await installed(root)) return root;
    } catch { /* A stale link must not prevent checking the next entry. */ }
  }
}

/** Return the same absolute paths for the server process and file watchers. */
async function installation(configured, env = process.env) {
  if (configured && !await installed(configured)) {
    throw new Error('Set landmark.home to the absolute installation directory containing std/std.lmk or std/core.lmk.');
  }
  let home = configured || env.LMK_HOME;
  let lib = env.LMK_LIB;
  if (!await installed(home)) {
    const login = await loginEnvironment(env);
    if (await installed(login.LMK_HOME)) {
      home = login.LMK_HOME;
      lib ||= login.LMK_LIB;
    } else {
      home = await cliHome(env);
    }
  }
  return { home: home && normalize(home), lib: lib && isAbsolute(lib) ? normalize(lib) : undefined };
}

module.exports = { installation };
