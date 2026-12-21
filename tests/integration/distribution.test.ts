import { expect, test } from 'bun:test';
import { captureHistory } from '../../extension/capture.ts';
import { withHost } from '../fixtures/pi-host.ts';
import { drive, installPlain } from '../fixtures/rpc.ts';

test('Distribution filters the prepared request to Messages without an extra provider call', async () => {
  await withHost(async ({ cwd, env, agent, cli, wire }) => {
    installPlain(agent);
    const { menus } = await drive(cwd, env, ['Distribution', 'Messages', 'Cancel'], true, cli, '/context inspect');
    wire.check();
    expect(wire.requests.length).toBe(2);
    const [initial, ranked, filtered] = menus;
    if (!initial || !ranked || !filtered) throw Error('Missing distribution menu');
    expect(initial.options.some(row => row.startsWith('tools['))).toBe(true);
    const message = ranked.options.find(row => row.startsWith('Messages'));
    if (!message) throw Error('Missing Messages category');
    expect(/\d+([.]\d+)?%/.test(message)).toBe(true);
    expect(/estimat/i.test(ranked.title)).toBe(true);
    expect(/token/i.test(ranked.title)).toBe(true);
    const rows = filtered.options.filter(row => /^(input\[|tools\[|instructions\b)/.test(row));
    const index = wire.requestAt(0).input.findIndex(item => typeof item === 'object' && item !== null &&
      'role' in item && item.role === 'user');
    expect(index).toBeGreaterThanOrEqual(0);
    expect(rows.length).toBe(1);
    expect(rows[0]?.startsWith(`input[${index}]`)).toBe(true);
    expect(rows[0]?.includes('Messages')).toBe(true);
  });
}, 90_000);

async function measure(payload: unknown) {
  const { distribution } = await import('../../extension/accounting.ts');
  const history = captureHistory();
  history.record(payload, 'offline/probe', 'synthetic');
  const capture = history.latest();
  if (!capture) throw Error('Missing synthetic capture');
  return distribution(capture);
}

test('rank each observed segment once and round duplicate Unicode messages separately', async () => {
  const message = { role: 'user', content: '漢漢漢' };
  const { total, groups } = await measure({
    instructions: 'one + two',
    tools: [{ function: { name: 'mcp__a__b', parameters: { type: 'object' } } }, { name: 'read' }],
    input: [message, message, { type: 'tool_search_output' }, { role: 'tool' }, { type: 'compaction' }],
    other: '?',
  });
  // Each message occupies 37 UTF-8 bytes. Together they cost 20, not 19.
  // The other segments occupy 11, 64, 15, 29, 15, 21 and 3 bytes.
  expect(total).toBe(62);
  expect(groups.map(group => group.tokens)).toEqual([20, 16, 8, 6, 4, 4, 3, 1]);
  const expected = new Map([
    ['Messages', 20], ['MCP declarations', 16], ['Discovery results', 8],
    ['Summaries', 6], ['Tool declarations', 4], ['Tool results', 4],
    ['Instructions', 3], ['Unclassified', 1],
  ]);
  for (const group of groups) {
    expect(expected.get(group.name)).toBe(group.tokens);
    expect(group.count).toBe(group.name === 'Messages' ? 2 : 1);
    expect(group.percent).toBeCloseTo(100 * group.tokens / 62, 0);
    expected.delete(group.name);
  }
  expect(expected.size).toBe(0);
});

test('exclude incomplete segments but keep observed instructions when other content is missing', async () => {
  const partial = [
    { role: 'user', content: 'data:image/png;base64,AAAA' },
    { role: 'assistant', content: 'Bearer synthetic' },
    { role: 'tool', content: Array(257).fill(0) },
  ];
  const { total, groups } = await measure({ instructions: 'one + two', input: partial });
  expect(total).toBe(3);
  expect(groups.find(group => group.name === 'Instructions')?.percent).toBe(100);
  const missing = await measure({ input: partial });
  expect(missing.total).toBe(0);
  expect(missing.groups.every(group => group.tokens === 0 && group.percent === 0)).toBe(true);
});
