// Run inside an isolated VS Code Extension Development Host with
// --extensionTestsPath pointing at this file.
const assert = require('node:assert/strict');
const vscode = require('vscode');

async function until(description, check) {
  for (let tries = 0; tries < 100; tries++) {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for ' + description);
}

exports.run = async () => {
  // Simulate launching a GUI without LMK_HOME. Keep the expected path
  // separate so the client has to discover it through the user's shell.
  const sdk = process.env.LANDMARK_TEST_SDK || process.env.LMK_HOME;
  assert.ok(sdk, 'Set LANDMARK_TEST_SDK or LMK_HOME for the smoke test');
  if (process.env.LANDMARK_TEST_SDK) delete process.env.LMK_HOME;
  assert.ok(require('node:fs').existsSync(require('node:path').join(sdk, 'std', 'std.lmk')),
    'LMK_HOME does not contain std/std.lmk');
  const doc = await vscode.workspace.openTextDocument({
    language: 'lmk', content: 'fn main() { let value: int = "hello"; }'
  });
  const editor = await vscode.window.showTextDocument(doc);
  await vscode.extensions.getExtension('nemesys.landmark').activate();
  const issues = () => vscode.languages.getDiagnostics(doc.uri).filter(d => d.source === 'landmark');
  await until('type diagnostics', () => issues().some(d => d.code === 'LSP-TYPE'));
  await editor.edit(edit => edit.replace(doc.lineAt(0).range, 'fn main() { Console::printLine("ok"); }'));
  await until('cleared diagnostics', () => !issues().length);
  const position = doc.positionAt(doc.getText().indexOf('printLine'));
  const list = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', doc.uri, position);
  assert.ok(list.items.some(item => item.label === 'printLine'), 'SDK completion missing');
  const documented = list.items.find(item => item.label === 'printLine');
  assert.ok(documented.documentation?.value?.includes('standard output'), 'Missing completion documentation');
  const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', doc.uri, position);
  assert.ok(hovers.some(h => h.contents.some(v => v.value?.includes('standard output'))), 'Missing hover documentation');
  const signature = await vscode.commands.executeCommand('vscode.executeSignatureHelpProvider',
    doc.uri, doc.positionAt(doc.getText().indexOf('("ok")') + 1));
  assert.ok(signature.signatures[0].parameters[0].documentation.value.includes('newline'),
    'Missing parameter documentation');
  const defs = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', doc.uri, position);
  const expected = require('node:path').join(sdk, 'std', 'lmk', 'env.lmk');
  assert.ok(defs.some(d => (d.uri || d.targetUri).fsPath === expected),
    'SDK definition must resolve under LMK_HOME/std');
  const replace = text => editor.edit(edit => edit.replace(
    new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), text));
  await replace('fn number(): int { return "bad"; }\n' +
    'fn main() { let mut x = 0; x = false; Console::printLine(true); }');
  await until('return, assignment and argument errors', () =>
    issues().some(d => d.message.includes('Expected int, got string')) &&
    issues().some(d => d.message.includes('Expected int, got boolean')) &&
    issues().some(d => d.message.includes('No compatible function')));
  await replace('fn main() { let x = __object; let y = comptime(1 / 0); }');
  await until('semantic checks', () => issues().some(d => d.message.includes('enclosing receiver')) &&
    issues().some(d => d.message.includes('division by zero')));
  // The bundled server must understand the installed SDK's thread
  // intrinsics, even when all source comes from an unsaved document.
  await replace([
    'fn read(q: IntChannel): int { return q.receive().unwrap(); }',
    'fn inspect(p: Ref[int]): int { return 1; }',
    'fn main() {',
    '    let x = 42;',
    '    let a = Thread::start(__local, inspect, copy(__local, x));',
    '    let b = Thread::start(__local, fn(): int { return x; });',
    '    let c = parallel(__local, read, IntChannel::new(__local, 1));',
    '}'
  ].join('\n'));
  await until('thread transfer and worker isolation diagnostics', () =>
    issues().some(d => d.message.includes('cannot transfer Ref[int]')) &&
    issues().some(d => d.message.includes('named function without captures')) &&
    issues().some(d => d.message.includes('Worker isolation')));
  const channelMembers = async () => {
    const at = doc.positionAt(doc.getText().indexOf('q.receive') + 2);
    const list = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', doc.uri, at);
    return list.items.map(item => item.label);
  };
  await until('non-suspending pool channel completions', async () => {
    const names = await channelMembers();
    return names.includes('receiveOr') && !names.includes('receive') && !names.includes('send');
  });
  await replace('fn read(q: IntChannel): int { return q.receive().unwrap(); }\n' +
    'fn main() { let join = Thread::start(__local, read, IntChannel::new(__local, 1)); }');
  await until('dedicated loop inference and cleared worker errors', async () => {
    const at = doc.positionAt(doc.getText().indexOf('join ='));
    const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', doc.uri, at);
    return !issues().length && (await channelMembers()).includes('receive') &&
      hovers.some(h => h.contents.some(v => v.value?.includes('Task[int]')));
  });
  // The installed SDK defines the handles. Only the bundled frontend can
  // enforce the payload rules and resolve the allocating read overload.
  await replace([
    'class State { public link: Ref[int]; }',
    'fn main() {',
    '    let bad = SharedRef[State]::new(__local, State { link: copy(__local, 1) });',
    '    let text = SharedRef[string]::new(__local, "ok").deref();',
    '}'
  ].join('\n'));
  await until('shared payload and lifetime diagnostics', () =>
    issues().some(d => d.message.includes('pointer-free')) &&
    issues().some(d => d.message.includes('deref(ctx)')));
  await replace([
    'fn read(slot: AtomicRef[int]): int { return slot.read(); }',
    'fn main() {',
    '    let slot = AtomicRef[int]::new(__local, SharedRef[int]::new(__local, 1));',
    '    let work = parallel(__local, read, slot);',
    '    let text = SharedRef[string]::new(__local, "ok").deref(__local);',
    '}'
  ].join('\n'));
  await until('valid shared reads clear diagnostics', () => !issues().length);
  await replace('fn pick(x: int): int { return x; }\nfn pick(x: string): string { return x; }\n' +
    'fn main() { let s = pick("ok"); }');
  await until('selected overload', async () => {
    const place = doc.positionAt(doc.getText().lastIndexOf('pick') + 2);
    const targets = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', doc.uri, place);
    return targets.some(d => (d.range || d.targetRange).start.line === 1);
  });
  await until('inferred hover', async () => {
    const local = doc.positionAt(doc.getText().lastIndexOf('s ='));
    const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', doc.uri, local);
    return hovers.some(h => h.contents.some(v => v.value?.includes('s: string')));
  });
  await replace('fn main() { let p = copy(__local, 42); p.deref().');
  await until('chained generic completion', async () => {
    const completions = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider',
      doc.uri, doc.positionAt(doc.getText().length));
    return completions.items.some(item => item.label === 'unwrap' && item.detail.includes('int'));
  });
  // Exercise inference even when the generic has no callers. The last
  // identifier in a chain should have its own type and source location.
  await replace([
    'class Leaf { public n: int; exclusive key: int; public fn read(this): int { return this.n; } }',
    'class Tree[type T] { public leaf: Leaf; public fn get(this): Leaf { return this.leaf; }',
    'public fn probe(this) { let fixed = this.leaf.n; fixed = 1;',
    'let value = this.get().n; let result = this.leaf.read(); let bad = this.get().key; } }'
  ].join('\n'));
  await until('generic scope and mutability diagnostics', () =>
    issues().some(d => d.message.includes('mutable location')) &&
    issues().some(d => d.message.includes('exclusive Leaf.key')));
  for (const chain of ['this.leaf.n', 'this.get().n', 'this.leaf.read']) {
    const offset = doc.getText().indexOf(chain) + chain.lastIndexOf('.') + 1;
    const at = doc.positionAt(offset);
    const hover = await vscode.commands.executeCommand('vscode.executeHoverProvider', doc.uri, at);
    assert.ok(hover.some(h => h.contents.some(v => v.value?.includes('int'))), 'Missing hover for ' + chain);
    const defs = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', doc.uri, at);
    assert.ok(defs.some(d => (d.range || d.targetRange).start.line === 0), 'Missing definition for ' + chain);
  }
  await replace('fn main(){let message="🌊";}');
  const edits = await vscode.commands.executeCommand('vscode.executeFormatDocumentProvider',
    doc.uri, { tabSize: 4, insertSpaces: true });
  // VS Code may minimize the server's replacement into several small edits.
  assert.ok(edits.length);
  await editor.edit(builder => edits.forEach(edit => builder.replace(edit.range, edit.newText)));
  assert.equal(doc.getText().replaceAll('\r\n', '\n'), 'fn main() {\n    let message = "🌊";\n}\n');
  await replace('fn main() {}');
  await vscode.commands.executeCommand('landmark.restartLanguageServer');
  const symbols = await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider', doc.uri);
  assert.ok(symbols.some(s => s.name === 'main'), 'Outline after restart missing');
  // A real workspace file exercises the file selector, root negotiation
  // and SDK navigation independently of the untitled document above.
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (folder?.uri.scheme === 'file') {
    const fs = require('node:fs/promises');
    const path = require('node:path');
    const dir = await fs.mkdtemp(path.join(folder.uri.fsPath, 'landmark-smoke-'));
    try {
      const source = path.join(dir, 'src');
      await fs.mkdir(source);
      await fs.writeFile(path.join(dir, 'config.json'), '{"name":"sample","type":"app"}');
      const dep = path.join(source, 'util.lmk');
      const entry = path.join(source, 'main.lmk');
      await fs.writeFile(dep, 'fn nearby(): int { return 42; }');
      await fs.writeFile(entry, 'import "self:util";\nfn main() { let n: int = nearby(); }');
      const main = await vscode.workspace.openTextDocument(entry);
      await vscode.window.showTextDocument(main);
      const use = main.positionAt(main.getText().indexOf('nearby') + 2);
      await until('workspace definition', async () => {
        const found = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', main.uri, use);
        return found.some(d => (d.uri || d.targetUri).fsPath === dep);
      });
      const helper = await vscode.workspace.openTextDocument(dep);
      const changeHelper = async text => {
        const edit = new vscode.WorkspaceEdit();
        edit.replace(helper.uri, helper.lineAt(0).range, text);
        assert.ok(await vscode.workspace.applyEdit(edit));
      };
      const mainErrors = () => vscode.languages.getDiagnostics(main.uri)
        .filter(d => d.source === 'landmark');
      await changeHelper('fn nearby(): string { return "changed"; }');
      await until('unsaved import in caller', () => mainErrors().some(d => d.message.includes('Expected int')));
      assert.equal(await fs.readFile(dep, 'utf8'), 'fn nearby(): int { return 42; }');
      await changeHelper('fn nearby(): int { return 42; }');
      await until('caller recheck', () => mainErrors().length === 0);
      await helper.save();
      const unopened = vscode.Uri.file(path.join(source, 'extra.lmk'));
      await fs.writeFile(unopened.fsPath, 'fn unused() { let region: Context; }');
      await until('background diagnostic', () => vscode.languages.getDiagnostics(unopened)
        .some(d => d.message.includes('explicit lifetime')));
      await fs.writeFile(unopened.fsPath, 'fn unused() { lifetime region; }');
      await until('background invalidation', () => vscode.languages.getDiagnostics(unopened).length === 0);
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');

      // The checkout has its own builtins. Keep a deliberate error alongside
      // a legal trait so an empty, not-yet-published result cannot pass.
      const checkout = path.join(dir, 'library checkout');
      const core = path.join(checkout, 'lmk', 'core.lmk');
      const base = path.join(checkout, 'lmk', 'base.lmk');
      await fs.mkdir(path.dirname(core), { recursive: true });
      await fs.writeFile(path.join(checkout, 'std.lmk'), 'import "std:lmk/base";');
      await fs.writeFile(core, 'final class int;');
      await fs.writeFile(base, 'import "std:lmk/core";\nbase From[type T] {}\nfinal class int;');
      const library = await vscode.workspace.openTextDocument(base);
      await vscode.window.showTextDocument(library);
      const libraryErrors = () => vscode.languages.getDiagnostics(library.uri)
        .filter(d => d.source === 'landmark');
      await until('misplaced int declaration', () => libraryErrors()
        .some(d => d.code === 'PARSE-CLASS-002' && d.range.start.line === 2));
      const targets = await vscode.commands.executeCommand('vscode.executeDefinitionProvider',
        library.uri, new vscode.Position(0, 13));
      assert.ok(targets.some(d => (d.uri || d.targetUri).fsPath === core),
        'Standard library imports should stay in the checkout');
      assert.ok(!libraryErrors().some(d => d.code === 'PARSE-BASE-002'),
        'From is legal in std::lmk::base');
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
  console.log('Landmark extension smoke test passed');
};
