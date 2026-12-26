// The grammar remains declarative. The extension host only manages the
// native server process and delegates document synchronization to LSP.
const vscode = require('vscode');
const { LanguageClient, TransportKind } = require('vscode-languageclient/node');
const { isAbsolute, join } = require('node:path');
const { existsSync } = require('node:fs');

let client;
let pending = Promise.resolve();

async function stop() {
  const previous = client;
  client = undefined;
  if (previous) await previous.dispose();
}

async function activate(context) {
  let watchers = [];
  context.subscriptions.push({ dispose: () => watchers.forEach(w => w.dispose()) });

  // Serialize command and configuration restarts. The old client must
  // release its diagnostics and providers before the next one registers.
  function restart() {
    pending = pending.then(async () => {
      await stop();
      const config = vscode.workspace.getConfiguration('landmark');
      const suffix = process.platform === 'win32' ? '.exe' : '';
      const command = config.get('server.path') ||
        context.asAbsolutePath('server/landmark-language-server' + suffix);
      const packageLibrary = config.get('packageLibrary.path');
      if (packageLibrary && !isAbsolute(packageLibrary)) {
        throw new Error('landmark.packageLibrary.path must be an absolute directory path.');
      }
      if (!isAbsolute(command) || !existsSync(command)) {
        throw new Error('Install the extension for this platform or configure landmark.server.path.');
      }
      // The native server inherits the extension host's environment. Watch
      // the same installed files, including SDKs outside the workspace.
      watchers.forEach(w => w.dispose());
      const home = process.env.LMK_HOME;
      const sdk = home && isAbsolute(home) && join(home, 'std');
      const lib = packageLibrary || process.env.LMK_LIB ||
        (home && isAbsolute(home) && join(home, 'lib'));
      const pattern = '**/*.{lmk,landmark}';
      const patterns = [pattern, '**/config.json', '**/lmk.lock'];
      if (sdk && isAbsolute(sdk)) patterns.push(new vscode.RelativePattern(sdk, '**/*.lmk'));
      if (lib && isAbsolute(lib)) patterns.push(new vscode.RelativePattern(lib, '**/{*.lmk,config.json}'));
      watchers = patterns.map(glob => vscode.workspace.createFileSystemWatcher(glob));
      client = new LanguageClient('landmark', 'Landmark',
        { command, args: ['--stdio'], transport: TransportKind.stdio },
        {
          documentSelector: ['file', 'untitled'].map(scheme => ({
            scheme, language: 'lmk', ...(scheme === 'file' ? { pattern: '**/*.{lmk,landmark}' } : {})
          })),
          initializationOptions: {
            packageLibrary: packageLibrary || undefined
          },
          synchronize: { fileEvents: watchers }
        });
      await client.start();
    }).catch(error => {
      void vscode.window.showErrorMessage(
        'Landmark language server failed to start. ' + error.message + ' Syntax highlighting remains available.');
    });
    return pending;
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('landmark.restartLanguageServer', restart),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('landmark.server.path') ||
          event.affectsConfiguration('landmark.packageLibrary.path')) void restart();
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(restart)
  );
  await restart();
}

async function deactivate() {
  await pending;
  await stop();
}

module.exports = { activate, deactivate };
