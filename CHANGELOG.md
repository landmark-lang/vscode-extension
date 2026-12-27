# Change log

## 0.0.6

- Added Format Document with Rust-style block layout, operator spacing and indentation that respects the editor settings.
- Added checks for immutable assignments and inaccessible members while editing unfinished or uninstantiated generic code. Hover, Go to Definition and completion now follow chains of fields and method results.
- Check uncalled concrete methods when editing the standard library and offer completion for the `#stringify` attribute.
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
