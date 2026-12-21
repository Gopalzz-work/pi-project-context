import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';
import { instructions } from '../fixtures/replay.ts';

type Host = Parameters<Parameters<typeof withHost>[0]>[0];
const fixture = (name: string) => join(import.meta.dir, '../fixtures', name);

async function send(host: Host, name: 'native' | 'observed' | 'reject' | 'compact', ...extensions: string[]) {
  const session = join(host.root, name + '.jsonl');
  const header = { type: 'session', version: 3, id: 'fixed-session', timestamp: '2026-01-01T00:00:00.000Z', cwd: host.cwd };
  writeFileSync(session, JSON.stringify(header) + '\n', { flag: 'wx' });
  const phase = name === 'native' || name === 'observed' ? 'evidence' : name;
  await host.run([fixture('session.mjs'), session, phase, ...extensions.map(fixture)]);
}

function fingerprint(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function matchesTrace(host: Host, prepared: string, status: number) {
  const events = readFileSync(join(host.cwd, 'observer.trace'), 'utf8');
  return events === `prepared ${prepared}\nhttp ${status}\n`;
}

test('chat: the observer sees the ordered prepared request and does not change the request or tool registry', async () => {
  await withHost(async host => {
    await send(host, 'native');
    await send(host, 'observed', 'provider-observer.ts');
    expect(host.wire.requests.length).toBe(2);
    const request = host.wire.requestAt(1);
    expect(Boolean(instructions(request))).toBe(true);
    expect(JSON.stringify(request.tools ?? []).includes('"name":"read"')).toBe(true);
    expect(JSON.stringify(request.input.slice(1)).includes('evidence turn')).toBe(true);
    expect(fingerprint(request) === fingerprint(host.wire.requestAt(0))).toBe(true);
    const [native, observed] = readFileSync(join(host.cwd, 'registry.trace'), 'utf8').trim().split('\n');
    expect(Boolean(native) && native === observed).toBe(true);
    expect(matchesTrace(host, fingerprint(request), 200)).toBe(true);
  });
}, 90_000);

test('chat: a later handler changes the serialized model and the endpoint rejects the changed request', async () => {
  await withHost(async host => {
    host.wire.rejectModel('summary');
    await send(host, 'reject', 'provider-observer.ts', 'provider-rewrite.ts');
    expect(host.wire.requests.length).toBe(1);
    const request = host.wire.requestAt(0);
    expect(request.model === 'summary').toBe(true);
    const prepared = fingerprint({ ...request, model: 'probe' });
    expect(prepared === fingerprint(request)).toBe(false);
    expect(matchesTrace(host, prepared, 400)).toBe(true);
  });
}, 45_000);

test('manual compaction: compare public events with the separate summary request', async () => {
  await withHost(async host => {
    writeFileSync(join(host.agent, 'settings.json'), JSON.stringify({ compaction: { keepRecentTokens: 0 } }));
    await send(host, 'compact', 'provider-observer.ts');
    expect(host.wire.requests.length).toBe(2);
    const chat = host.wire.requestAt(0);
    const summary = host.wire.requestAt(1);
    expect(JSON.stringify(summary.input).includes('compact turn')).toBe(true);
    expect(fingerprint(chat) === fingerprint(summary)).toBe(false);
    expect(matchesTrace(host, fingerprint(chat), 200)).toBe(true);
  });
}, 45_000);
