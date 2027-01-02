# Landmark for VS Code

Open a `.lmk` or `.landmark` file or select **Landmark** from the language mode menu. The extension provides syntax highlighting, live diagnostics, completion, hover information, go to definition and an outline. The platform package includes the Rust language server. It reads the standard library from your Landmark installation.

## Set up Landmark

Set `LMK_HOME` to the absolute Landmark installation directory on the machine running the VS Code extension host. For example, when launching from a shell in the installation directory, use

```sh
export LMK_HOME="$PWD"
test -f "$LMK_HOME/std/std.lmk"
```

The extension uses the following search order.

1. The machine setting `landmark.home`, when configured.
2. `LMK_HOME` inherited by the extension host.
3. On macOS and Linux, `LMK_HOME` from an interactive login shell. This reads `.zshrc` for zsh even when you launch VS Code from the desktop. Discovery runs in your home directory and waits up to five seconds.
4. The installation containing `bin/lmc` on the extension host's `PATH`. The extension follows symbolic links without running the compiler.

Use **Landmark: Restart Language Server** after changing a shell profile. To select an installation directly, set the following in User Settings on the machine running the extension. For Remote SSH, containers or WSL, use the remote installation path.

```json
{
  "landmark.home": "/absolute/path/to/Landmark"
}
```

Choose the directory containing `std`. Hosted packages load `std/std.lmk` and core packages load `std/core.lmk`. Without an SDK the editor can still check local syntax and simple primitive assignments. Project type checking requires a matching installation.

## Create a project

Run `lmc new hello` to create an application or `lmc new --lib math` to create a library. Open the resulting directory in VS Code. Applications start in `src/main.lmk` and libraries in `src/lib.lmk`. Use `lmc build` from the project directory to produce native output.

## Documentation comments

Write `///` lines or a `/** … */` block immediately above a declaration, before attributes and visibility modifiers. Use Markdown, including fenced examples. A single `///` line separates paragraphs. A blank source line or an ordinary comment ends the association.

```landmark
/// Repeat a message on standard output.
/// @param message Text to print.
/// @param count Number of lines to write.
/// @returns The number of lines written.
fn repeat(message: string, count: int): int {
    let mut i = 0;
    while i < count {
        Console::printLine(message);
        i += 1;
    }
    return i;
}
```

Hover over the name or expand a completion to read its documentation. Type `(` or `,` inside a call, or run **Trigger Parameter Hints**, to see the current signature and parameter. Method calls omit the implicit `this` parameter. Parameter names in `@param` tags must match the declaration.

## Editing

Use **Format Document** to apply Rust-style spacing and indentation. The formatter respects your tab size, tabs or spaces, and line endings. It preserves literal spelling and comments, and skips documents with unmatched delimiters or lexer errors. To enable formatting on save just for Landmark, use the following VS Code settings.

```json
{
  "[lmk]": {
    "editor.defaultFormatter": "nemesys.landmark",
    "editor.formatOnSave": true,
    "editor.insertSpaces": true,
    "editor.tabSize": 4
  }
}
```

Hover over any part of a chain such as `this.child.read().value` to inspect its type. The server checks write permissions and visibility while you edit, including in methods without callers. Compiler checks refine overloads and generic instantiations when the program is complete enough to resolve them.

### Receivers, Self and match expressions

Hover over `Self` to see the enclosing type, including generic arguments. Go to Definition opens its declaration. Type `Self::` to complete associated functions and enum variants. Type `this.` to complete instance members.

At the first parameter of a method, choose `comptime this` to require a receiver whose value is known at compile time. Other arguments can still be runtime values. For example, in `fn scale(comptime this, n: int): int`, the method can use `comptime(this.value)` while the caller supplies `n` at runtime. Hover over `this` to see the enclosing type. Signature help for `meter.scale(` shows `n` as the first argument.

A compile-time receiver is read-only. To also accept a runtime receiver, provide an overload with `this`. The compiler selects the compile-time overload for a known receiver when both signatures otherwise match.

A missing match arm produces a diagnostic naming the uncovered variants. Use a final `_ => expression` to ignore the remaining cases or `other => expression` to use the entire value as `other` inside that arm.

## Example

```landmark
fn delayed(ctx: Context, n: int): Task[int] {
    return spawn(ctx, fn(): int {
        await sleep(__local, 1);
        return n + 1;
    });
}

fn main() {
    lifetime request;
    let answer = await delayed(request, 41);
    Console::printLine(answer as string);
}
```

The grammar recognizes square-bracket generics, base implementations, attributes such as `#operator("[]=")`, compile-time expressions, context literals, tuple fields, nested comments and multiline strings. Removed `null` and `undefined` literals receive an invalid scope. The selected color theme determines how scopes look.

## Using the language server

Open the project folder to resolve local imports. Type `Console::` for static functions, `.` after a typed variable for its members or `#` for declaration attributes. Use **F12** on a symbol to jump to its definition, including SDK declarations. Unsaved files and unfinished functions support navigation.

The compiler checks declarations, assignments, return types, arguments, generic constraints, overloads, visibility, lifetimes and mandatory `comptime` evaluation. The Problems panel includes unopened sources and follows unsaved edits across imports. When you open a single source file, the server checks its package entry point for concrete generic calls. Test sources use the same discovery rules and in-memory test entry point as `lmc test`. Tests never execute during editing. The server verifies installed dependencies against `config.json` and an existing `lmk.lock`. Use `lmc add` to declare a Git or local path package and `lmc get --locked` to restore existing dependencies. The editor checks pinned revisions and package hashes locally. It never fetches dependencies in the background.

When editing an incomplete expression, completion and navigation can fall back to the local index. A worker timeout leaves syntax features available. Native compilation, linking and execution still require a build. Legacy `.lmia` files retain syntax highlighting.

The **Landmark: Restart Language Server** command restarts the process and resynchronizes open files. The following optional machine settings accept absolute paths.

- `landmark.home` selects the SDK and overrides automatic discovery.
- `landmark.server.path` overrides the bundled executable.
- `landmark.packageLibrary.path` selects the installed packages folder. The default is `LMK_LIB` if set, otherwise `$LMK_HOME/lib`.

## Threads and channels

The server checks `Thread::start` against the installed SDK. Use a named entry function without captures. Inputs can include copied scalars and synchronized handles such as `IntChannel`, `AtomicInt` and `AtomicBool`. The checker follows fields and enum payloads to find loop-owned values such as references, arrays, strings, tasks and sockets. Results must contain only copied scalar values. A direct launch from a global initializer fails at runtime and appears in Problems.

SDK ABI 7 provides generic `Mutex[T]` and `RwLock[T]` for tasks on one loop. Their scoped callbacks receive guards. A read guard exposes `get()`, while exclusive guards also expose `set(value)`. The Problems panel reports writes through a read guard.

Use `SharedRef[T]` for an immutable snapshot, `AtomicRef[T]` to publish replacements and `OnceLock[T]` to initialize a value across threads. Keep `OnceCell[T]` on one loop. The Problems panel flags nested loop-local references in shared payloads. Use `deref(ctx)` to copy a shared string or array into the current loop. Pool workers can read fixed-size scalar snapshots using `SharedRef.deref()` and `AtomicRef.read()`.

A dedicated thread has its own event loop. Its joining task supports `cancel()`, `timeout(ctx, ms)` and `outcome(ctx)`. A pool job submitted through `parallel` cannot suspend. Inside such a job the server limits channel completions to `trySend`, `receiveOr`, `size`, `isClosed` and `close`. Use `send` and `receive` on an event loop when work needs to wait for a peer.

## C imports and core packages

Use `#header("name.h")` above an `unsafe foreign fn`. The editor offers `#symbol` for a C name and `#cSize` for `size_t` slots. Calls require an `unsafe` block or function. The editor never runs C to check a document. Use `lmc build` for native signature and linker diagnostics.

Set `"prelude": "core"` in `config.json` to limit automatic imports for a package. The default hosted prelude includes the core APIs.

Use `if comptime(Target::arch() == "aarch64")` to select instructions. The editor evaluates `Target::os()`, `Target::arch()`, `Target::freestanding()` and manifest target conditions for its hosted platform. A cross build or a custom `CC` can select a different target.

Inside an unsafe scope, `asm("add %0, %0, #1" : "+r"(value));` uses a mutable register operand on AArch64. VS Code highlights instructions and placeholders in double-quoted and multiline assembly templates. Landmark checks operand types and mutability. Run `lmc build` for target-specific assembler diagnostics.

## Developing the extension

Use Node.js 22, a current stable Rust toolchain and sibling `compiler`, `lib`, `language-server` and `std` directories. Run these commands from the extension directory.

```sh
npm ci
npm test
npm run test:server
npm run build
```

The build bundles the language client and compiles the Rust server for the host. Set `LMK_HOME` before launching VS Code for development. Press **F5** for an Extension Development Host. Use **Developer: Inspect Editor Tokens and Scopes** to inspect highlighting. For a smoke test, launch an isolated VS Code instance with this directory as `--extensionDevelopmentPath` and the absolute path of `test/extension.cjs` as `--extensionTestsPath`.

Package separately for each host OS and architecture. For example, an Apple silicon Mac can run `npx vsce package --no-dependencies --target darwin-arm64`. The target label must match the binary built on that machine.

The `landmarkToolchain` versions in `package.json` identify the compiler frontend and server for the release. The workflow checks the stable frontend version before building and runs the server extracted from each VSIX to verify its version.

The [release workflow](https://github.com/landmark-lang/vscode-extension/actions/workflows/publish.yml) builds x64 and ARM64 packages for Windows, macOS and Linux. Select **Run workflow** on `stable` and leave **Publish to both registries** unchecked to download and test the VSIX files.

To release manually, start a new run on `stable` and select **Publish to both registries**. Pushing a tag matching the extension version, such as `v0.0.22`, also publishes automatically. Both routes require all six packages to pass verification before publishing to Visual Studio Marketplace and Eclipse Open VSX.
