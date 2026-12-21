import assert from 'node:assert/strict';
import { stripVTControlCharacters } from 'node:util';
import { fileURLToPath } from 'node:url';

const { createAgentSession, DefaultResourceLoader, initTheme, SessionManager } = await import(process.env.PROBE_SDK);
const { theme } = await import(new URL('./modes/interactive/theme/theme.js', process.env.PROBE_SDK));
initTheme('dark');
const resourceLoader = new DefaultResourceLoader({
  cwd: process.cwd(), agentDir: process.env.PI_CODING_AGENT_DIR,
  additionalExtensionPaths: [fileURLToPath(new URL('./dashboard.ts', import.meta.url))],
});
await resourceLoader.reload();
const { session } = await createAgentSession({ resourceLoader, sessionManager: SessionManager.inMemory() });
let closed = false;
try {
  await session.bindExtensions({ mode: 'tui', uiContext: {
    theme, notify() {},
    async custom(factory) {
      const tui = { terminal: { rows: 24 }, requestRender() {} };
      const view = await factory(tui, theme, undefined, () => { closed = true; });
      function screen(width) {
        const raw = view.render(width);
        const lines = raw.map(stripVTControlCharacters);
        assert.ok(raw.every((line, i) => line === lines[i]));
        assert.ok(lines.length <= tui.terminal.rows);
        assert.ok(lines.every(line => line.length <= width));
        assert.ok(lines[0].includes('SYNTHETIC'));
        return lines.join('\n');
      }
      const overview = screen(110);
      assert.ok(overview.includes('[MMMMMMTTTSSPPCRU....]'));
      assert.ok(overview.includes('> M Messages 600 30%'));
      for (const label of ['Measured', 'Estimated', 'Missing', 'Empty']) assert.ok(overview.includes(label));
      tui.terminal.rows = 8;
      assert.ok(screen(28).includes('Enter Esc exit'));
      tui.terminal.rows = 10;
      view.invalidate();
      for (let i = 0; i < 6; i++) view.handleInput('\x1b[B');
      assert.ok(screen(32).includes('> U Unclassified 100 5%'));
      view.handleInput('\r');
      assert.ok(screen(32).includes('Esc back'));
      tui.terminal.rows = 24;
      view.invalidate();
      assert.ok(screen(110).includes('Unclassified'));
      view.handleInput('\x1b');
      assert.ok(screen(110).includes('> U Unclassified 100 5%'));
      assert.ok(!closed);
      view.handleInput('\x1b[A');
      assert.ok(screen(32).includes('> R Results'));
      view.handleInput('\x1b');
    },
  } });
  assert.ok(session.extensionRunner.getCommand('dashboard-demo'));
  await session.prompt('/dashboard-demo');
  assert.ok(closed);
} finally {
  session.dispose();
}
