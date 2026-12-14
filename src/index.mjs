import { propertyName } from './ast.mjs';
import { origin } from './value-origin.mjs';

export const rule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow dynamic `in` operator lookups on plain object literal dictionaries, which match inherited Object.prototype keys.',
    },
  },
  create({ sourceCode, report }) {
    if (!/\bin\b/u.test(sourceCode.text)) {
      return {};
    }
    return {
      BinaryExpression(node) {
        if (node.operator !== 'in' || node.left.type === 'PrivateIdentifier') {
          return;
        }
        const key = origin(sourceCode, node.left);
        if (key.type === 'Literal' || (key.type === 'TemplateLiteral' && !key.expressions.length)) {
          return;
        }
        const record = origin(sourceCode, node.right);
        // Only closed literal dictionaries. Spreads can be intentional guards against overrides.
        if (
          record.type !== 'ObjectExpression' ||
          !record.properties.length ||
          record.properties.some(
            (p) =>
              p.type !== 'Property' ||
              p.kind !== 'init' ||
              p.method ||
              propertyName(p) === '__proto__',
          )
        ) {
          return;
        }
        report({
          node,
          message:
            'Dynamic membership on a literal dictionary includes inherited keys. Use Object.hasOwn or Map.has.',
        });
      },
    };
  },
};

export default {
  meta: { name: 'oxlint-no-inherited-in-lookup' },
  rules: {
    'no-inherited-in-lookup': rule,
  },
};
