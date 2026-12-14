# oxlint-no-inherited-in-lookup

An Oxlint JavaScript plugin that disallows dynamic `key in dict` membership checks against plain object literal dictionaries, where inherited `Object.prototype` keys evaluate to `true`.

## The Problem

JavaScript's `in` operator walks the entire prototype chain—not just an object's own properties. When a plain object literal (`{ ... }`) is used as a lookup table, allowlist, or handler dispatch map, checking a dynamic key with `in` matches every property inherited from `Object.prototype`:

```js
const ALLOWED_ROLES = { admin: true, editor: true };

'toString' in ALLOWED_ROLES;      // true
'constructor' in ALLOWED_ROLES;   // true
'valueOf' in ALLOWED_ROLES;       // true
'hasOwnProperty' in ALLOWED_ROLES; // true
'__proto__' in ALLOWED_ROLES;     // true
```

In production, this causes subtle correctness and security failures:

- **Allowlist and validation bypasses**: Checking `if (input in ALLOWED_VALUES)` accepts `"constructor"` or `"toString"` as valid keys, and `ALLOWED_VALUES[input]` then returns a truthy function from `Object.prototype` instead of `undefined`.
- **Unsafe handler dispatch**: Patterns like `if (action in HANDLERS) HANDLERS[action](payload)` execute inherited prototype methods (`Object.prototype.toString`, `Object.prototype.constructor`, etc.) when given untrusted input.
- **Corrupted lookups and downstream crashes**: Returning `STATUS_LABELS[code]` after `code in STATUS_LABELS` yields a function where a string or config object was expected, breaking serialization, React rendering, or downstream property access.

Built-in rules like `no-prototype-builtins`, `prefer-object-has-own`, and `guard-for-in` do not flag dynamic `in` checks on literal dictionaries.

## Problematic Code

### Direct dynamic lookup on an object literal

```ts
const STATUS_CODE = { ok: 200, created: 201, accepted: 202 };

export function isKnownStatus(status: string): boolean {
  // 'toString' in STATUS_CODE === true
  return status in STATUS_CODE;
}
```

### Lookup through `const` aliases and TypeScript wrappers

The rule tracks `const` aliases and unwraps TypeScript type assertions (`as const`, `satisfies`, `!`), catching dictionaries even when aliased or typed.

```ts
const ROLES = { owner: 'full', member: 'read' } as const;
const allowed = ROLES;

export function hasRole(role: string): boolean {
  return role in allowed;
}
```

### Dynamic template literals and computed keys

```ts
const HANDLERS = {
  user_created: handleCreate,
  user_deleted: handleDelete,
};

export function hasHandler(entity: string, event: string): boolean {
  return `${entity}_${event}` in HANDLERS;
}
```

## Safe Alternatives

### Use `Object.hasOwn()`

`Object.hasOwn()` checks only own properties and ignores the prototype chain:

```ts
const STATUS_CODE = { ok: 200, created: 201, accepted: 202 } as const;

export function isKnownStatus(status: string): boolean {
  return Object.hasOwn(STATUS_CODE, status);
}
```

### Use `Map` or `Set`

`Map.prototype.has()` and `Set.prototype.has()` have no prototype-key collisions and support arbitrary string keys cleanly:

```ts
const HANDLERS = new Map([
  ['user_created', handleCreate],
  ['user_deleted', handleDelete],
]);

export function hasHandler(entity: string, event: string): boolean {
  return HANDLERS.has(`${entity}_${event}`);
}
```

### Use a null-prototype object (`{ __proto__: null, ... }` or `Object.create(null)`)

When a dictionary has no prototype, `in` only matches own keys. The rule also allows static literal keys (like `'ok' in STATUS_CODE`), private brand checks (`#field in instance`), objects containing spreads (`{ ...overrides }`), and non-literal parameters:

```ts
const ROLES = { __proto__: null, owner: 'full', member: 'read' };

export function hasRole(role: string): boolean {
  return role in ROLES;
}
```

## Usage

Install the plugin alongside Oxlint:

```bash
npm install --save-dev oxlint oxlint-no-inherited-in-lookup
```

Add it to `.oxlintrc.json`:

```json
{
  "jsPlugins": ["oxlint-no-inherited-in-lookup"],
  "rules": {
    "oxlint-no-inherited-in-lookup/no-inherited-in-lookup": "error"
  }
}
```

You can also import the rule directly to compose it into a custom Oxlint plugin:

```js
import { rule as noInheritedInLookup } from 'oxlint-no-inherited-in-lookup';

export default {
  meta: { name: 'my-plugin' },
  rules: {
    'no-inherited-in-lookup': noInheritedInLookup,
  },
};
```

## Development

```bash
npm install
npm test
```

## License

MIT © Brendan Irvine-Broque — see [LICENSE](LICENSE).
