// Exercise the same Oniguruma regular expressions and incremental line state
// as VS Code. Plain JS regex tests miss scope leaks and rule precedence.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { before, test } = require('node:test');
const tm = require('vscode-textmate');
const onig = require('vscode-oniguruma');
const manifest = require('../package.json');

const extension = path.join(__dirname, '..');
const workspace = path.join(extension, '..');
const contribution = manifest.contributes.grammars.find(g => g.language === 'lmk');
let grammar;

before(async () => {
    await onig.loadWASM(fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')));
    const registry = new tm.Registry({
        onigLib: Promise.resolve({
            createOnigScanner: patterns => new onig.OnigScanner(patterns),
            createOnigString: text => new onig.OnigString(text)
        }),
        loadGrammar: async scope => {
            assert.equal(scope, contribution.scopeName);
            const file = path.resolve(extension, contribution.path);
            return tm.parseRawGrammar(fs.readFileSync(file, 'utf8'), file);
        }
    });
    grammar = await registry.loadGrammar(contribution.scopeName);
    assert.equal(grammar.tokenizeLine('let').tokens[0].scopes[0], 'source.lmk');
});

function tokenize(source, file = 'snippet') {
    let stack = tm.INITIAL;
    const tokens = [];
    for (const [i, line] of source.split(/\r?\n/).entries()) {
        const result = grammar.tokenizeLine(line, stack, 1000);
        const at = file + ':' + (i + 1);
        assert.ok(!result.stoppedEarly, 'Tokenization timed out at ' + at);
        stack = result.ruleStack;
        for (const token of result.tokens) {
            const text = line.slice(token.startIndex, token.endIndex);
            if (text.trim()) tokens.push({ text, scopes: token.scopes, at });
        }
    }
    assert.equal(stack.depth, 1, 'Unclosed scope in ' + file + ': ' + stack);
    return tokens;
}

function expect(tokens, text, scope, index = 0) {
    const token = tokens.filter(t => t.text === text)[index];
    assert.ok(token, 'Missing token ' + JSON.stringify(text));
    assert.ok(token.scopes.includes(scope + '.lmk'),
        token.at + ' expected ' + text + ' in ' + scope + ', got ' + token.scopes.join(' '));
}

test('ordinary identifiers, contextual lifetimes and receiver contexts', () => {
    const tokens = tokenize([
        'let test = async; let self = lifetime; lifetime request;',
        'let p = Ref[int]::of(request, 42); defer delete(p);',
        'let borrowed = ref this.data; let types = tuple(Self, Base);',
        '__local __object __static $local $object $static $loop value.$12',
        'let empty: Ref[int]; None Some(0) null undefined'
    ].join('\n'));
    for (const name of ['test', 'async', 'self', 'lifetime'])
        expect(tokens, name, 'variable.other.readwrite');
    expect(tokens, 'lifetime', 'keyword.declaration.lifetime', 1);
    expect(tokens, 'request', 'entity.name.lifetime');
    for (const context of ['__local', '__object', '__static'])
        expect(tokens, context, 'constant.language.context');
    for (const label of ['$loop', '$local', '$object', '$static'])
        expect(tokens, label, 'entity.name.label');
    expect(tokens, '$12', 'variable.other.member.tuple');
    expect(tokens, 'ref', 'keyword.operator.word');
    expect(tokens, 'this', 'variable.language.this');
    expect(tokens, 'defer', 'keyword.control');
    expect(tokens, 'None', 'constant.language.variant');
    expect(tokens, 'Some', 'constant.language.variant');
    expect(tokens, 'null', 'invalid.illegal.removed');
    expect(tokens, 'undefined', 'invalid.illegal.removed');
});

test('comptime receivers keep the modifier and instance scopes inside signatures', () => {
    const tokens = tokenize([
        'impl Counter {',
        '    public fn read[type T](comptime this, n: T): T {',
        '        let k = comptime(this.value); return n;',
        '    }',
        '    public fn make(comptime n: int): Self { return Self { value: n }; }',
        '}'
    ].join('\n'));
    expect(tokens, 'comptime', 'storage.modifier');
    expect(tokens, 'comptime', 'meta.receiver.comptime');
    expect(tokens, 'this', 'variable.language.this');
    expect(tokens, 'this', 'meta.receiver.comptime');
    expect(tokens, 'this', 'variable.language.this', 1);
    assert.deepEqual(tokens.filter(t => t.scopes.includes('meta.receiver.comptime.lmk'))
        .map(t => t.text), ['comptime', 'this']);
});

test('base requirements, attributes, constraints and nested signatures', () => {
    const tokens = tokenize([
        'import "self:math" as calc;',
        'base Add[type T != ReferenceType] {',
        '  #operator("+") #intrinsic("add") public fn plus(this, other: T): Self;',
        '}',
        'impl Add[int] for Count { fn plus(this, other: int): Self {return this;} }',
        '#custom #native("lm_foo") foreign fn run[type U == Iterable[?]](',
        '  ctx: Context, comptime n: int, item: tuple(U, Ref[Array[int]]),',
        '  callback: fn(U) => Task[Option[U]]): Task[Unit];',
        'let result = await spawn(__local, fn(): int { return calc::f[int](42); });',
        'let work = items[i] < limit && a[0] > b[1];'
    ].join('\n'));
    for (const name of ['operator', 'intrinsic', 'native', 'custom'])
        expect(tokens, name, 'entity.name.function.annotation');
    expect(tokens, 'Add', 'entity.name.type');
    expect(tokens, 'T', 'entity.name.type');
    expect(tokens, '?', 'variable.language.wildcard');
    expect(tokens, 'plus', 'entity.name.function');
    expect(tokens, 'run', 'entity.name.function');
    expect(tokens, 'ctx', 'variable.parameter');
    expect(tokens, 'callback', 'variable.parameter');
    expect(tokens, 'comptime', 'storage.modifier');
    expect(tokens, 'Array', 'meta.type.arguments');
    expect(tokens, 'await', 'keyword.control');
    expect(tokens, 'spawn', 'support.function');
    expect(tokens, 'calc', 'entity.name.namespace', 1);
    expect(tokens, 'f', 'entity.name.function.call');
    expect(tokens, 'i', 'variable.other.readwrite');
    assert.equal(tokens.find(t => t.text === 'i').scopes.length, 2);
    expect(tokens, '<', 'keyword.operator.comparison');
    expect(tokens, '>', 'keyword.operator.comparison');
});

test('operators are consumed as complete tokens in source order', () => {
    const operators = {
        'punctuation.accessor.static': ['::'],
        'punctuation.separator.type': [':'],
        'keyword.operator.arrow': ['=>'],
        'keyword.operator.assignment': [':=', '='],
        'keyword.operator.assignment.compound': ['+=', '-=', '*=', '/=', '%='],
        'keyword.operator.arithmetic': ['+', '-', '*', '/', '/~', '%'],
        'keyword.operator.logical': ['&&', '||', '!'],
        'keyword.operator.bitwise': ['&', '|', '^', '<<', '>>'],
        'keyword.operator.comparison': ['==', '!=', '<', '<=', '>', '>='],
        'keyword.operator.word': ['ref', 'as', 'is', 'typeof', 'typename', 'sizeof']
    };
    const symbols = Object.values(operators).flat();
    const tokens = tokenize(symbols.join(' '));
    assert.deepEqual(tokens.map(t => t.text), symbols);
    for (const [scope, group] of Object.entries(operators))
        for (const symbol of group) expect(tokens, symbol, scope);
});

test('literals, nested comments and multiline strings isolate their contents', () => {
    const tokens = tokenize([
        '/** docs /* nested */ still docs */ fn demo() {',
        '  /* nested /* comment */ remains',
        '  inside */ let value = 0x1_F5FA + 0B10_11 + 380_000 + 1.25e-3 + 2E+4;',
        '  let a = "\\u1F5FA\\n\\\" // #operator"; let b = \'\\t\';',
        '  let multi = `await /*',
        '  #native`; // null',
        '  let c = "\\q"; return true;',
        '}'
    ].join('\n'));
    expect(tokens, ' still docs ', 'comment.block.documentation');
    expect(tokens, 'demo', 'entity.name.function');
    expect(tokens, '  inside ', 'comment.block');
    expect(tokens, '0x1_F5FA', 'constant.numeric.hex');
    expect(tokens, '0B10_11', 'constant.numeric.binary');
    for (const value of ['380_000', '1.25e-3', '2E+4'])
        expect(tokens, value, 'constant.numeric.decimal');
    expect(tokens, '\\u1F5FA', 'constant.character.escape.unicode');
    for (const escape of ['\\t', '\\n', '\\"'])
        expect(tokens, escape, 'constant.character.escape');
    expect(tokens, '\\q', 'invalid.illegal.escape');
    expect(tokens, '  #native', 'string.quoted.other.multiline');
    expect(tokens, 'return', 'keyword.control');
    assert.ok(!tokens.some(t => t.scopes.includes('meta.annotation.lmk')));
});

test('editor pairs and indentation follow Landmark delimiters', () => {
    const language = manifest.contributes.languages.find(l => l.id === contribution.language);
    const config = require(path.join(extension, language.configuration));
    assert.ok(language.extensions.includes('.lmk'));
    assert.ok(config.autoClosingPairs.some(pair => pair.open === '`' && pair.close === '`'));
    const { increaseIndentPattern, decreaseIndentPattern } = config.indentationRules;
    const indent = new RegExp(increaseIndentPattern);
    const dedent = new RegExp(decreaseIndentPattern);
    for (const line of ['fn f() {', '  fn f(', '  let xs = [ // items']) assert.match(line, indent);
    for (const line of ['// {', 'let x = "{";', 'a < b', 'x = y; // [']) assert.doesNotMatch(line, indent);
    for (const line of ['}', '  ]', '  );']) assert.match(line, dedent);
    assert.deepEqual('pair.$12 $label __local'.match(new RegExp(config.wordPattern, 'g')),
        ['pair', '$12', '$label', '__local']);
});

const lexer = path.join(workspace, 'compiler/src/lexer/mod.rs');
test('compiler keyword dispatch stays covered', { skip: !fs.existsSync(lexer) }, () => {
    const rust = fs.readFileSync(lexer, 'utf8');
    const dispatch = rust.split('fn keyword_or_ident(')[1].split('_ => TokenKind::Identifier')[0];
    const names = Array.from(dispatch.matchAll(/"([a-zA-Z_]+)"/g), match => match[1]);
    assert.ok(names.length > 40);
    for (const name of names) {
        const [token] = tokenize(name);
        assert.equal(token.text, name);
        assert.match(token.scopes.at(-1), /^(?:keyword|storage|variable\.language|constant\.language)\./, name);
    }
});

for (const folder of ['std', 'compiler/test/src', 'compiler/tests/fixtures']) {
    const root = path.join(workspace, folder);
    test('tokenize ' + folder, { skip: !fs.existsSync(root) }, t => {
        const files = fs.readdirSync(root, { recursive: true }).filter(file => file.endsWith('.lmk'));
        assert.ok(files.length);
        for (const file of files) {
            const tokens = tokenize(fs.readFileSync(path.join(root, file), 'utf8'), file);
            for (const token of tokens) {
                assert.ok(token.scopes.length > 1 && !token.scopes.at(-1).startsWith('invalid.'),
                    token.at + ' unexpected ' + JSON.stringify(token.text) + ' in ' + token.scopes);
            }
        }
        t.diagnostic(files.length + ' Landmark source files');
    });
}

test('multiline generics and incomplete edits recover at a block boundary', () => {
    const tokens = tokenize([
        'type Work = fn(Array[lib::Item]) => Task[',
        '    Option[Ref[int]]',
        '];',
        'fn take',
        '(value: Work) { return value; }',
        'fn unfinished(x: List[int {',
        '    let retry = [1, 2];',
        '}',
        'fn next() { return; }'
    ].join('\n'));
    expect(tokens, 'lib', 'meta.type.arguments');
    expect(tokens, 'Option', 'meta.type.arguments');
    expect(tokens, 'take', 'entity.name.function');
    expect(tokens, 'value', 'variable.parameter');
    expect(tokens, 'next', 'entity.name.function');
    for (const name of ['retry', '1', '2'])
        assert.equal(tokens.find(t => t.text === name).scopes.length, 2);
});

test('documentation scopes distinguish tags and ordinary comments', () => {
    const tokens = tokenize([
        '/// @param count Number of items.',
        '/** @returns An item. */',
        '// @param ignored',
        '//// divider',
        'fn read(count: int): int { return count; }'
    ].join('\n'));
    expect(tokens, '@param', 'storage.type.documentation');
    expect(tokens, 'count', 'variable.parameter.documentation');
    expect(tokens, '@returns', 'storage.type.documentation');
    expect(tokens, '// @param ignored', 'comment.line.double-slash');
    expect(tokens, '//// divider', 'comment.line.double-slash');
    expect(tokens, 'read', 'entity.name.function');
});

test('library visibility is a namespace modifier', () => {
    const tokens = tokenize('__library__ class Record { __library__ public value: int; }');
    for (const index of [0, 1]) expect(tokens, '__library__', 'storage.modifier', index);
});

test('assembly scopes end before constraints and Landmark operands', () => {
    const tokens = tokenize([
        'unsafe {',
        '    asm volatile("add %[dst], x0, #2" : [dst] "=r"(result));',
        '    asm(',
        '        `movq %0, %%rax',
        '         nop` :: "r"(result) : "rax");',
        '    let plain = "nop";',
        '}'
    ].join('\n'));
    expect(tokens, 'asm', 'keyword.other.asm');
    expect(tokens, 'volatile', 'storage.modifier.volatile');
    expect(tokens, 'add', 'keyword.control.instruction.assembly');
    expect(tokens, '%[dst]', 'variable.parameter.assembly');
    expect(tokens, '%0', 'variable.parameter.assembly');
    expect(tokens, 'x0', 'variable.other.register.assembly');
    expect(tokens, '%%rax', 'variable.other.register.assembly');
    expect(tokens, '#2', 'constant.numeric.assembly');
    expect(tokens, 'nop', 'keyword.control.instruction.assembly');
    expect(tokens, 'nop', 'string.quoted.double', 1);
    assert.ok(!tokens.some(t => t.text === 'result' && t.scopes.includes('meta.assembly.lmk')));
});

test('Self, whole-value patterns and compression types', () => {
    const tokens = tokenize([
        'fn start(): Self { return Self::new(); }',
        'let n = match item { Some(_) => 0, rest => rest.unwrap(), };',
        'let packed = Gzip::compress(__local, bytes);',
        'let data = Zstd::decompress(__local, input, 4096);'
    ].join('\n'));
    expect(tokens, 'Self', 'storage.type', 1);
    expect(tokens, '_', 'variable.language.wildcard');
    expect(tokens, 'rest', 'variable.parameter.pattern');
    expect(tokens, 'Gzip', 'support.class');
    expect(tokens, 'Zstd', 'support.class');
});

test('inferred callback names stay distinct from function types and body references', () => {
    const tokens = tokenize([
        'let f: fn(int, Item) => int = fn(left, right) => left;',
        'run(fn(value, scale: int) { return value; });'
    ].join('\n'));
    for (const name of ['left', 'right', 'value', 'scale'])
        expect(tokens, name, 'variable.parameter');
    for (const name of ['int', 'Item'])
        assert.ok(!tokens.find(t => t.text === name).scopes.includes('variable.parameter.lmk'));
    expect(tokens, 'left', 'variable.other.readwrite', 1);
});

test('atomic and shared types keep their SDK scopes in nested generics', () => {
    const tokens = tokenize([
        'let ready = AtomicBool::new(__local, false);',
        'let local: OnceCell[int];',
        'let shared: Option[SharedRef[string]];',
        'let slot: AtomicRef[int];',
        'let label = OnceLock[string]::new(__local);',
        'let custom: SharedRefWrapper;'
    ].join('\n'));
    for (const name of ['AtomicBool', 'OnceCell', 'SharedRef', 'AtomicRef', 'OnceLock']) {
        expect(tokens, name, 'support.class');
    }
    expect(tokens, 'SharedRefWrapper', 'entity.name.type');
});

test('generic locks and their guard types use SDK scopes', () => {
    for (const name of ['Mutex', 'MutexGuard', 'RwLock', 'RwLockReadGuard', 'RwLockWriteGuard']) {
        expect(tokenize(`let value: Option[${name}[int]];`), name, 'support.class');
    }
});
