import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import plugin, { rule } from '../src/index.mjs';

const root = resolve(import.meta.dirname, '..');
const pluginPath = join(root, 'src/index.mjs');
const oxlintBin =
  process.env.OXLINT_BIN ??
  (existsSync(join(root, 'node_modules/.bin/oxlint'))
    ? join(root, 'node_modules/.bin/oxlint')
    : 'oxlint');

function lint(t, code, filename = 'case.ts') {
  const dir = mkdtempSync(join(tmpdir(), 'oxlint-no-inherited-in-lookup-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const configPath = join(dir, '.oxlintrc.json');
  const filePath = join(dir, filename);
  writeFileSync(
    configPath,
    JSON.stringify({
      categories: { correctness: 'off' },
      jsPlugins: [pluginPath],
      rules: {
        'oxlint-no-inherited-in-lookup/no-inherited-in-lookup': 'error',
      },
    }),
  );
  writeFileSync(filePath, code);
  const result = spawnSync(oxlintBin, ['-c', configPath, '-f', 'json', filePath], {
    cwd: dir,
    encoding: 'utf8',
  });
  assert.ifError(result.error);
  assert.ok(result.status === 0 || result.status === 1, result.stderr || result.stdout);
  return JSON.parse(result.stdout).diagnostics;
}

test('exports plugin metadata and standalone rule', () => {
  assert.equal(plugin.meta.name, 'oxlint-no-inherited-in-lookup');
  assert.equal(plugin.rules['no-inherited-in-lookup'], rule);
});

test('flags dynamic `in` lookup on a plain object literal', (t) => {
  const diagnostics = lint(t, 'function check(role: string) { return role in { admin: true, editor: true }; }');
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].code, 'oxlint-no-inherited-in-lookup(no-inherited-in-lookup)');
  assert.match(diagnostics[0].message, /Object\.hasOwn or Map\.has/u);
});

test('flags dynamic `in` lookup through const aliases and TypeScript assertions', (t) => {
  const diagnostics = lint(
    t,
    'const data = { one: 1, two: 2 } as const; const dict = data; export const ok = (id: string) => id in dict;',
  );
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].code, 'oxlint-no-inherited-in-lookup(no-inherited-in-lookup)');
});

test('flags dynamic template literal and expression keys on a literal dictionary', (t) => {
  const diagnostics = lint(
    t,
    `const handlers = { get: () => 1, post: () => 2 };
    export function has(prefix: string, name: string) {
      return \`\${prefix}_\${name}\` in handlers || name.toLowerCase() in handlers;
    }`,
  );
  assert.equal(diagnostics.length, 2);
});

test('allows static literal and static template keys on literal dictionaries', (t) => {
  const diagnostics = lint(
    t,
    `const data = { one: 1, two: 2 };
    const staticKey = 'one';
    const staticTemplate = \`two\`;
    export const checks = ['one' in data, \`two\` in data, staticKey in data, staticTemplate in data];`,
  );
  assert.deepEqual(diagnostics, []);
});

test('allows Object.hasOwn, Map.has, null-prototype objects, spreads, and parameters', (t) => {
  const diagnostics = lint(
    t,
    `const data = { one: 1, two: 2 };
    const lookup = new Map([['one', 1]]);
    const nullProto = { __proto__: null, one: 1 };
    const created = Object.create(null);
    export function f(id: string, param: Record<string, unknown>, claims: Record<string, number>) {
      return (
        Object.hasOwn(data, id) ||
        lookup.has(id) ||
        id in nullProto ||
        id in created ||
        id in { ...claims } ||
        id in param ||
        id in {}
      );
    }`,
  );
  assert.deepEqual(diagnostics, []);
});

test('allows private brand checks and object literals with methods or accessors', (t) => {
  const diagnostics = lint(
    t,
    `class Box {
      #secret = 1;
      static isBox(value: unknown) {
        return #secret in (value as object);
      }
    }
    const api = { run() { return 1; } };
    const accessor = { get value() { return 1; } };
    export const checks = (key: string) => key in api || key in accessor || Box.isBox({});`,
  );
  assert.deepEqual(diagnostics, []);
});
