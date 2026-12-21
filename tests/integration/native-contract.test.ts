import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';

interface Row {
  scope: string;
  rule: string;
  contract: Record<string, unknown>;
}

const matrix: Record<string, Record<string, Row>> = JSON.parse(
  readFileSync(join(import.meta.dir, '../native-1.10.0.json'), 'utf8'),
);

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Keep constraints at their own node. A new keyword also changes the contract.
function contracts(schema: unknown) {
  const result = new Map<string, Record<string, unknown>>();
  function visit(path: string, node: unknown) {
    if (!object(node) || result.has(path)) throw Error(`Invalid native contract at ${path}`);
    const contract: Record<string, unknown> = {};
    result.set(path, contract);
    for (const [key, value] of Object.entries(node)) {
      if (key === 'description' || key === '$comment') continue;
      if (['properties', 'patternProperties', '$defs'].includes(key) && object(value)) {
        for (const [name, child] of Object.entries(value)) {
          const suffix = key === 'properties' ? name : key + '.' + name;
          visit(path + '.' + suffix, child);
        }
      } else if (key === 'anyOf' && Array.isArray(value)) {
        value.forEach((child, i) => visit(path + '|' + i, child));
      } else if (key === 'items' || (key === 'additionalProperties' && object(value))) {
        visit(path + (key === 'items' ? '[]' : '.*'), value);
      } else {
        contract[key] = value;
      }
    }
  }
  visit('$', schema);
  return result;
}

function check(schema: unknown, rows: Record<string, Row>) {
  const found = contracts(schema);
  for (const [path, contract] of found) {
    const row = rows[path];
    if (!row || !['project', 'restricted', 'global-only', 'unsupported'].includes(row.scope) || !row.rule) {
      throw Error(`Unclassified native field: ${path}`);
    }
    expect(contract, path).toEqual(row.contract);
  }
  expect(found.size).toBe(Object.keys(rows).length);
}

test('Pi 1.10.0 settings and MCP contracts have no unclassified fields', async () => {
  await withHost(async ({ cli }) => {
    const schemas = join(dirname(cli), '../..', 'schemas');
    for (const name of ['settings', 'mcp']) {
      const schema = JSON.parse(readFileSync(join(schemas, name + '.schema.json'), 'utf8'));
      const rows = matrix[name];
      if (!rows) throw Error(`Missing matrix for ${name}`);
      check(schema, rows);
      schema.properties.future = { type: 'string' };
      expect(() => check(schema, rows)).toThrow('Unclassified native field: $.future');
      delete schema.properties.future;
      // Change a real validation constraint without changing the set of paths.
      schema.required = ['futureRequiredKey'];
      expect(() => check(schema, rows)).toThrow();
    }
  });
});
