import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';

const { createAgentSession, DefaultResourceLoader, initTheme, ModelRuntime, SessionManager } =
  await import(process.env.PROBE_SDK);
const { theme } = await import(new URL('./modes/interactive/theme/theme.js', process.env.PROBE_SDK));
const { KeybindingsManager } = await import(new URL('./core/keybindings.js', process.env.PROBE_SDK));
const defaults = new KeybindingsManager();
const custom = new KeybindingsManager({
  'tui.select.down': 'd', 'tui.select.up': 'u', 'tui.select.confirm': 'y', 'tui.select.cancel': 'q',
});
initTheme('dark');
const [, , file, ...extensions] = process.argv;
const modelRuntime = await ModelRuntime.create();
const model = modelRuntime.getModel('offline', 'probe');
assert.ok(model);
const resourceLoader = new DefaultResourceLoader({
  cwd: process.cwd(), agentDir: process.env.PI_CODING_AGENT_DIR, additionalExtensionPaths: extensions,
});
await resourceLoader.reload();
const { session } = await createAgentSession({
  modelRuntime, model: { ...model, contextWindow: 100_000 }, resourceLoader,
  sessionManager: SessionManager.open(file), thinkingLevel: 'off',
});

// Only fixed check names leave this process. Never save screen text or request data.
const failures = [];
let pending = [];
let stage = 'startup';
function check(ok, label) {
  if (!ok) failures.push(`${stage}: ${label}`);
}
const uiContext = {
  theme, getAllThemes: () => [], setStatus() {},
  notify(_message, type) { check(type !== 'error', 'command error'); },
  async select() { check(false, 'native list instead of overlay'); },
  async input() { return 'messages'; },
  async custom(factory, options) {
    const step = pending.shift();
    if (!step) { check(false, 'unexpected dialog'); return; }
    check(options?.overlay, 'overlay');
    const tui = { terminal: { rows: 48, columns: 120 }, requestRender() {} };
    let closed = false;
    let result;
    const keys = stage === 'custom' ? custom : defaults;
    const view = await factory(tui, theme, keys, value => { closed = true; result = value; });
    function screen() {
      const { rows, columns } = tui.terminal;
      const raw = view.render(columns);
      const lines = raw.map(stripVTControlCharacters);
      check(lines.length <= rows && lines.every(line => line.length <= columns), 'screen bounds');
      const focus = lines.findIndex(line => line.startsWith('> '));
      // Pi can insert an ANSI reset and an ellipsis after the category name.
      const accent = theme.fg('accent', '> ').split('> ')[0];
      check(focus >= 0 && raw[focus].startsWith(accent + '> '), 'theme and focus');
      return { lines, text: lines.join('\n'), active: lines[focus]?.slice(2).split(' · ')[0] };
    }
    function resize(columns, rows) {
      Object.assign(tui.terminal, { columns, rows });
      view.invalidate();
      return screen();
    }
    function choose(label) {
      for (let i = 0; i < 32; i++) {
        if (screen().active?.includes(label)) { view.handleInput('\r'); return; }
        view.handleInput('\x1b[B');
      }
      check(false, 'keyboard selection');
      view.handleInput('\x1b');
    }
    step({ screen, resize, choose, press: key => view.handleInput(key), completedWith: value => closed && result === value });
    check(closed, 'picker closed');
    return result;
  },
};

function overview({ screen, resize, press, choose }) {
  const { lines, text, active } = screen();
  for (const label of ['Overview', '/context', 'estimated', 'probe']) check(text.includes(label), label);
  check(/100(?:,?000|k)\b/i.test(text), 'capacity');
  for (const action of ['Inspect', 'Diff', 'Resources', 'MCP', 'Settings', 'Compaction model', 'Usage', 'Search', 'Sort', 'Cancel']) {
    check(lines.some(line => line.slice(2) === action), action);
  }
  const compact = resize(30, 10);
  check(compact.active === active && compact.text.includes('Enter Esc'), 'compact controls');
  press('\x1b[B');
  const next = screen().active;
  check(next !== active && resize(120, 48).active === next, 'resize keeps selection');
  press('\x1b[A');
  if (stage === 'empty') check(text.includes('No captured request'), 'empty state');
  else {
    check(text.includes('Prepared') && !text.includes('No captured request'), 'prepared state');
    if (stage === 'small') {
      const shares = lines.filter(line => /Messages|Tool declarations|Instructions|Unclassified/.test(line))
        .flatMap(line => line.match(/\d+(?:\.\d+)?(?=%)/g) ?? []).map(Number);
      check(shares.length >= 2 && shares.every((share, i) => !i || share <= shares[i - 1]), 'ranked categories');
      check(/estimated 12\/100000 tokens · remaining 99988/.test(text), 'window after reply');
      check(/\[[#.]{16}\] # used · \. free/.test(text), 'window bar');
      choose('Sort');
      return;
    }
    check(/partial|omitted/i.test(text), 'oversized warning');
  }
  press('\x1b');
}

async function visit(name, ...steps) {
  if (!extensions.length) return;
  stage = name;
  pending = steps;
  await session.prompt('/context');
  check(!pending.length, 'missing picker');
}
try {
  await session.bindExtensions({ mode: 'tui', uiContext });
  if (extensions.length) {
    assert.ok(session.extensionRunner.getCommand('context'));
    // Check the same keyboard driver on the direct inspector before the overview.
    pending = [({ screen, press }) => {
      check(screen().text.includes('No captured request'), 'empty inspector');
      press('\x1b');
    }];
    await session.prompt('/context inspect');
    check(!pending.length, 'missing inspector');
  }
  await visit('empty', overview);
  await visit('custom', ({ screen, press, completedWith }) => {
    const first = screen().active;
    press('d');
    check(screen().active !== first, 'custom down');
    press('u');
    check(screen().active === first, 'custom up');
    for (let i = 0; i < 32 && screen().active !== 'Cancel'; i++) press('d');
    press('y');
    check(completedWith('Cancel'), 'custom confirm');
  });
  await visit('custom', ({ press, completedWith }) => {
    press('q');
    check(completedWith(undefined), 'custom cancel');
  });
  await session.prompt('small turn');
  const dark = theme.fg('accent', 'focus');
  initTheme('light');
  check(dark !== theme.fg('accent', 'focus'), 'theme change');
  await visit('small', overview, ({ screen, press }) => {
    const categories = screen().lines.filter(line => line.includes('% of request estimate'))
      .map(line => line.slice(2).split(' · ')[0]);
    check(categories.length >= 2 && categories.every((name, i) => !i || name >= categories[i - 1]), 'alphabetical order');
    press('/');
  }, ({ screen, choose }) => {
    const { text } = screen();
    check(text.includes('Messages') && !text.includes('Resources'), 'search results');
    choose('Messages');
  }, ({ screen, choose }) => {
    check(screen().text.includes('Read only'), 'inspector');
    choose('Back');
  }, ({ screen, press }) => {
    check(screen().text.includes('Overview'), 'return to overview');
    press('\x1b');
  });
  await session.prompt('large turn '.repeat(15_000));
  await visit('oversized', overview);
  await session.prompt('final turn');
  if (extensions.length) writeFileSync('overview.trace', JSON.stringify(failures));
} finally {
  session.dispose();
}
