import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { withHost } from '../fixtures/pi-host.ts';

test('the synthetic dashboard opens in Pi without a prompt or settings write', async () => {
  await withHost(async ({ cwd, agent, run, wire }) => {
    await run([join(import.meta.dir, '../fixtures/dashboard-probe.mjs')]);
    expect(wire.requests.length).toBe(0);
    expect(existsSync(join(cwd, '.pi', 'settings.json'))).toBe(false);
    expect(existsSync(join(agent, 'settings.json'))).toBe(false);
  });
}, 45_000);
