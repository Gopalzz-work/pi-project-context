import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { captureHistory } from '../../extension/capture.ts';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain } from '../fixtures/rpc.ts';

const marker = 'PROBE_39_PRIVATE';

async function diff(left: object, right: object) {
  const { compare } = await import('../../extension/accounting.ts');
  const history = captureHistory();
  for (const payload of [left, right]) history.record(payload, 'offline/probe', 'openai-responses');
  const [from, to] = history.all();
  if (!from || !to) throw Error('Missing comparison pair');
  const summary = compare(from, to).join('\n');
  expect(summary.includes(marker)).toBe(false);
  return summary;
}

test('identical content in separate captures shows no changes', async () => {
  const original = { instructions: marker, input: [{ role: 'user', content: marker }] };
  expect((await diff(original, original)).includes('No changes')).toBe(true);
});

function tool(description: string) {
  return { tools: [{ type: 'function', name: 'probe', description }] };
}

test('a changed declaration shows the UTF-8 byte difference without its description', async () => {
  const summary = await diff(tool(marker), tool(marker + 'ééé'));
  expect(/changed/i.test(summary)).toBe(true);
  expect(/tools\[0\]|declaration/i.test(summary)).toBe(true);
  expect(/\b6\s*(?:bytes|B)\b/i.test(summary)).toBe(true);
});

test('a same-size instruction edit is still a change', async () => {
  const summary = await diff({ instructions: marker + 'A' }, { instructions: marker + 'B' });
  expect(/changed/i.test(summary)).toBe(true);
  expect(/instruction/i.test(summary)).toBe(true);
});

test('removing a declaration does not remove its historical discovery result', async () => {
  const declaration = { type: 'function', name: 'mcp__probe', description: marker };
  const input = [{ type: 'tool_search_output', tools: [declaration] }];
  const summary = await diff({ tools: [declaration], input }, { input });
  expect(/removed/i.test(summary)).toBe(true);
  expect(/tools\[0\]|declaration/i.test(summary)).toBe(true);
  expect(/discovery|input\[0\]/i.test(summary)).toBe(false);
});

test('a retained discovery result is not a new declaration', async () => {
  const discovery = { type: 'tool_search_output', tools: [{ name: 'mcp__probe', description: marker }] };
  const message = { role: 'user', content: marker };
  const before = { input: [discovery] };
  const after = { input: [discovery, message] };
  const added = await diff(before, after);
  expect(/added/i.test(added)).toBe(true);
  expect(/input\[1\]|messages?/i.test(added)).toBe(true);
  expect(/discovery|declaration/i.test(added)).toBe(false);
  const removed = await diff(after, before);
  expect(/removed/i.test(removed)).toBe(true);
  expect(/input\[1\]|messages?/i.test(removed)).toBe(true);
  expect(/discovery|declaration/i.test(removed)).toBe(false);
});

test('inserting or removing an entry preserves the relative order of surviving messages', async () => {
  const pair = [{ role: 'user', content: 'one' }, { role: 'assistant', content: 'two' }];
  const longer = { input: [{ role: 'system', content: 'before' }, ...pair] };
  for (const summary of [await diff({ input: pair }, longer), await diff(longer, { input: pair })]) {
    expect(/reordered/i.test(summary)).toBe(false);
    expect(/added|removed/i.test(summary)).toBe(true);
  }
});

test('a reversed list does not report its stationary middle entry as moved', async () => {
  const input = ['one', 'two', 'three'].map(content => ({ role: 'user', content }));
  const summary = await diff({ input }, { input: input.toReversed() });
  expect(/reordered/i.test(summary)).toBe(true);
  expect(summary.includes('input[1] → input[1]')).toBe(false);
});

test('a change in message order is not a change in content', async () => {
  const first = { role: 'user', content: marker + 'A' };
  const second = { role: 'user', content: marker + 'B' };
  const summary = await diff({ input: [first, second] }, { input: [second, first] });
  expect(/reordered/i.test(summary)).toBe(true);
  expect(/\b(?:added|removed|changed)\b/i.test(summary)).toBe(false);
});

test('an omitted instruction is not evidence of a removal', async () => {
  const summary = await diff({ instructions: marker }, { instructions: marker.repeat(12_000) });
  expect(/unavailable|partial|omit|truncat/i.test(summary)).toBe(true);
  expect(/No changes|removed/i.test(summary)).toBe(false);
});

test('diff compares the latest pair and clears history without an extra request', async () => {
  await withHost(async ({ cwd, agent, env, cli, wire }) => {
    installPlain(agent);
    writeFileSync(join(cwd, 'result.txt'), marker);
    wire.replies.push(
      [{ name: 'read', args: { path: 'sample.txt' } }],
      [{ name: 'read', args: { path: 'result.txt' } }],
    );
    const view = await drive(cwd, env, ['Clear captures', 'Cancel'], true, cli, '/context diff').finally(() => {
      wire.check();
      // Two tool calls, the final answer and the next user turn.
      expect(wire.requests.length).toBe(4);
    });
    const earlier = wire.requestAt(1).input;
    const latest = wire.requestAt(2).input;
    const index = latest.findIndex(item => JSON.stringify(item).includes(marker));
    expect(index).toBeGreaterThanOrEqual(earlier.length);
    expect(view.text.includes(marker)).toBe(false);

    const [initial, cleared] = view.menus;
    if (!initial || !cleared) throw Error('Missing comparison or cleared history');
    for (const action of ['From', 'To', 'Clear captures', 'Cancel']) {
      expect(initial.options.some(option => option.startsWith(action))).toBe(true);
    }
    const summary = [initial.title, ...initial.options].join('\n');
    expect(summary.includes('offline/probe')).toBe(true);
    expect(/prepared/i.test(summary)).toBe(true);
    expect(/\d{2}:\d{2}/.test(summary)).toBe(true);
    expect(/added/i.test(summary)).toBe(true);
    expect(summary.includes(`input[${index}]`)).toBe(true);
    expect(summary.includes(`input[${earlier.length - 1}]`)).toBe(false);
    expect(/no (?:captur|request)|unavailable|empty|need two/i.test(cleared.title)).toBe(true);
    expect([cleared.title, ...cleared.options].join(' ').includes('offline/probe')).toBe(false);
  });
}, 90_000);
