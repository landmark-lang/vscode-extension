# Landmark for VS Code

Open a `.lmk` or `.landmark` file or select **Landmark** from the language mode menu. The extension provides TextMate syntax highlighting, matching brackets, quote pairing and indentation. It runs without a Landmark compiler or a language server.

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

Highlighting uses the text around each token. Resolving types, checking lifetimes and reporting compiler diagnostics require semantic analysis.

## Developing the extension

Use Node.js 22 and run `npm ci` followed by `npm test`. Tests load the contributed grammar with VS Code's TextMate and Oniguruma libraries. With sibling `compiler` and `std` checkouts, they also check the compiler keyword table and tokenize the standard library, example project and fixtures.

Press **F5** to start an Extension Development Host. Open a Landmark file and run **Developer: Inspect Editor Tokens and Scopes** to inspect a token.
