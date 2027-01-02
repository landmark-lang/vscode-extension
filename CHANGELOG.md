# Change log

## 0.0.22

### Changed

- Highlight generic mutexes, read-write locks and their scoped guards.
- Use language server 0.1.3 and compiler frontend 0.1.4 to infer guard types and flag writes through a read guard. Update the SDK to ABI 7.

## 0.0.21

### Added

- Highlight `AtomicBool`, `OnceCell`, `SharedRef`, `AtomicRef` and `OnceLock` as standard library types.
- Report unsafe shared payloads, including nested loop-local references, and missing destination lifetimes when reading shared strings and arrays.

### Changed

- Bundle language server 0.1.2 with compiler frontend 0.1.3. Use an ABI 6 SDK for the new shared-reference APIs.

## 0.0.20

- Highlight untyped callback parameters in arrow and block expressions.
- Show inferred parameter types, definitions and member completions while editing callbacks. Carry generic substitutions through calls and method chains.
- Use language server 0.1.1 with compiler 0.1.2 to check callback arguments, return types and generic constraints.

## 0.0.19

- Add an explicit publishing option to manual GitHub Actions runs. The run summary shows whether the verified packages will be published to Visual Studio Marketplace and Eclipse Open VSX.

## 0.0.18

- Keep native language server builds reproducible when the compiler releases a new version. Packaging checks the pinned compiler and server together before building the VSIX.

## 0.0.17

- Package and verify native Landmark language servers for x64 and ARM64 on Windows, macOS and Linux. Publish the same platform packages to Visual Studio Marketplace and Eclipse Open VSX.

## 0.0.16

- Resolve Git snapshots, local development paths and packages without a numeric version code using the compiler's project lock.
- Recheck imports when `lmk.lock` changes and report missing or modified packages without contacting the Git server.

## 0.0.15

- Recognize `comptime this` in method declarations, including generic methods and imported declarations. Offer receiver completion, highlight both keywords and flag `comptime mut this`.
- Show compile-time receiver requirements in hover and signature help. Keep argument hints aligned with the values supplied by the caller.
- Preserve chained completions when compile-time and runtime overloads share a result type, including `string.format`.

## 0.0.14

- Highlight `Zstd` alongside `Deflate`, `Zlib` and `Gzip` in Landmark code.

## 0.0.13

- Resolve `Self` to its enclosing type in generic methods, implementations, static calls and record literals. Preserve the type for hover, navigation and chained completions during edits.
- Report missing enum variants and unreachable arms. Support `_` and whole-value bindings as final match arms.

## 0.0.12

- Highlight inline assembly instructions, symbolic operands, registers and immediates in quoted and multiline templates. Complete `asm` and show its syntax on hover.
- Check unsafe scopes and assembly operands in the editor. Resolve `Target` queries and conditional package dependencies for the editor host without running native tools.

## 0.0.11

- Highlight and complete `__library__`. Check library access in diagnostics and hide inaccessible symbols from completions, including standard library members.

## 0.0.10

- Check `Thread::start` entries, captures, inputs and results against the compiler's thread transfer rules. Diagnose direct launches in global initializers.
- Restrict channel completions in `parallel` workers to the operations supported by the worker pool. Dedicated threads retain the full suspending channel API.
- Show task methods on thread joins while editing and explain the per-loop lifetime of `__static` on hover.

## 0.0.9

- Find `LMK_HOME` from an interactive login shell on desktop launches, including zsh profiles. Support an explicit `landmark.home` setting and discovery through an installed `lmc` on PATH.
- Report compiler type errors across unsaved files, nested project folders and test suites. Check initializers, assignments, calls and returns, and keep checking independent declarations after an error.
- Preserve diagnostics in files with object literals ending in member access. Show related compiler locations and distinguish multiple mismatches on one line.
- Show `unsafe` and `foreign` in function signatures and offer `#header`, `#symbol` and `#cSize` completions for C imports.
- Diagnose unsafe calls outside an unsafe block or function. Header checks run during the native build.
- Follow the package's `"prelude": "core"` setting in diagnostics, completion and navigation.

## 0.0.8

- Show Markdown from `///` and `/** … */` comments in hover cards and completion details, including documentation from imported modules and the standard library.
- Added signature help on `(` and `,` with overloads, active parameter highlighting, `@param` descriptions and `@returns` documentation.
- Continue documentation comments when pressing Enter and highlight documentation tags.

## 0.0.7

- Added **Format Document** with Rust-style block layout and operator spacing. It shares the formatter used by `lmc fmt` and respects the editor's indentation settings.
- Improved hover, Go to Definition and completion for chains of fields and method calls such as `this.child.read().value`.
- Added diagnostics for assignments to immutable values and access to restricted members, including in incomplete code and generic methods without concrete callers.
- Added checks for uncalled concrete methods when editing the standard library.
- Added completion for the `#stringify` attribute.

## 0.0.6

- Fixed false reserved identifier errors when editing a standard library checkout outside `$LMK_HOME/std`. Imports within the checkout now resolve to its own sources.

## 0.0.5

**Setup** — Requires VS Code 1.82 or later. Install the extension for your host platform and set `LMK_HOME` to the Landmark installation directory before starting VS Code. The language server reads the standard library from `$LMK_HOME/std`.

- Added a native Rust language server and VS Code client using the Language Server Protocol.
- Added live diagnostics for syntax, generic constraints, overloads, visibility, lifetime contexts and `comptime` evaluation.
- Added type information on hover, completion for chained expressions, document symbols and Go to Definition for the selected overload. Navigation and completion remain available while editing incomplete code.
- Added background checks for unopened files, unsaved changes across imports, installed dependencies and `lmk.lock`. Independent projects are checked in parallel, and new edits cancel outdated checks.
- Added the **Landmark: Restart Language Server** command and settings for a custom server executable and package directory. Installed packages default to `$LMK_HOME/lib` unless `LMK_LIB` or `landmark.packageLibrary.path` is set.

## 0.0.4

- Updated syntax highlighting for the current Landmark compiler and standard library.
- Added support for lifetime declarations, receiver and context literals, attributes, constrained generics, task expressions and nested block comments.
- Corrected operator precedence in the tokenizer and added binary numbers, numeric separators and Unicode escapes.
- Updated word selection, indentation and automatic pairing for multiline strings.
- Added tokenizer regression tests and checks against the compiler and SDK sources.

## Initial release

- Syntax highlighting.
