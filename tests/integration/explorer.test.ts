import { expect, test } from 'bun:test';
import { copyFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { comparePrefix } from '../fixtures/replay.ts';
import { drive, installPlain } from '../fixtures/rpc.ts';

const inspect = '/context inspect';
const marker = 'PROBE_37_RESULT';
const end = 'PROBE_37_END';
const secret = 'synthetic-credential-37';
const controls = '\u001b[31m\u009b2J\u202e';

type Menu = Awaited<ReturnType<typeof drive>>['menus'][number];

function screen(menu: Menu) {
  return [menu.title, ...menu.options].join('\n');
}

function checkSearch(menus: Menu[], path: string, category: RegExp) {
  const [initial, filtered, detail, restored] = menus;
  if (!initial || !filtered || !detail || !restored) throw Error('Missing explorer menu');
  expect(initial.title.includes('Prepared')).toBe(true);
  const rows = (menu: Menu) => menu.options.filter(option => /^(input|tools)\[/.test(option));
  expect(rows(initial).length).toBeGreaterThan(1);
  expect(rows(filtered).length).toBe(1);
  const row = rows(filtered)[0];
  if (!row) throw Error('Missing search result');
  expect(row.startsWith(path)).toBe(true);
  expect(/\b[1-9]\d* (B|bytes)\b/i.test(row)).toBe(true);
  expect(category.test(row)).toBe(true);
  expect(screen(detail).includes(path)).toBe(true);
  expect(rows(restored).length).toBe(1);
  expect(rows(restored)[0] === row).toBe(true);
  return screen(detail);
}

test('search opens a masked tool result and Back preserves the filter without changing chat', async () => {
  await withHost(async ({ cwd, env, agent, cli, wire }) => {
    installPlain(agent);
    writeFileSync(join(cwd, 'sample.txt'), [marker, controls, 'Bearer ' + secret, end].join(' '));
    wire.replies.push([{ name: 'read', args: { path: 'sample.txt' } }]);
    const view = await drive(cwd, env, ['Search', marker, 'input[', 'Back', 'Cancel'], true, cli, inspect);
    wire.check();
    // The tool call, its result and the next user turn are the only requests.
    expect(wire.requests.length).toBe(3);
    const request = wire.requestAt(1);
    const next = wire.requestAt(2);
    const index = request.input.findIndex(item => JSON.stringify(item).includes(marker));
    expect(index).toBeGreaterThanOrEqual(0);
    const result = JSON.stringify(request.input[index]);
    expect(result.includes(JSON.stringify(controls).slice(1, -1))).toBe(true);
    expect(result.includes(secret)).toBe(true);
    expect(result.includes(end)).toBe(true);
    expect(comparePrefix(request, next)).toBeNull();
    expect(next.input.length - request.input.length).toBe(2);
    expect(JSON.stringify(next.input.at(-1)).includes('second')).toBe(true);

    const detail = checkSearch(view.menus, `input[${index}]`, /\b(?:results?|outputs?)\b/i);
    expect(detail.includes(marker)).toBe(true);
    expect(detail.indexOf(end)).toBeGreaterThan(detail.indexOf(marker));
    expect(detail.includes('[redacted]')).toBe(true);
    expect(view.text.includes(secret)).toBe(false);
    expect(['\u001b', '\u009b', '\u202e'].some(control => view.text.includes(control))).toBe(false);
  });
}, 90_000);

test('search opens a tool declaration with its description and parameters', async () => {
  await withHost(async ({ cwd, env, agent, cli, wire }) => {
    installPlain(agent);
    copyFileSync(join(import.meta.dir, '../fixtures/probe-extension.ts'), join(agent, 'extensions/probe.ts'));
    const description = 'Record allowed';
    const view = await drive(cwd, env, ['Search', description, 'tools[', 'Back', 'Cancel'], true, cli, inspect);
    wire.check();
    expect(wire.requests.length).toBe(2);
    const request = wire.requestAt(0);
    const tools = request.tools ?? [];
    const index = tools.findIndex(item => JSON.stringify(item).includes(description));
    expect(index).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(tools[index]).includes('parameters')).toBe(true);
    const detail = checkSearch(view.menus, `tools[${index}]`, /declaration/i);
    expect(detail.includes(description)).toBe(true);
    expect(detail.includes('parameters')).toBe(true);
    expect(comparePrefix(request, wire.requestAt(1))).toBeNull();
  });
}, 90_000);
