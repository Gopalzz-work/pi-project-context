import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';

const { createAgentSession, DefaultResourceLoader, initTheme, ModelRuntime, SessionManager } =
  await import(process.env.PROBE_SDK);
const { theme } = await import(new URL('./modes/interactive/theme/theme.js', process.env.PROBE_SDK));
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
  modelRuntime, model: { ...model, contextWindow: 100_000 }, resourceLoader, sessionManager: SessionManager.open(file), thinkingLevel: 'off',
});

const updates = [];
let dialogs = 0;
let footerChanges = 0;
let foreignUpdates = 0;
function dialog() { dialogs++; }
const uiContext = {
  theme, getAllThemes: () => [], notify() {},
  custom: dialog, select: dialog, confirm: dialog, input: dialog, editor: dialog,
  setFooter() { footerChanges++; },
  setStatus(key, text) {
    if (key !== 'project-context') foreignUpdates++;
    else updates.push(text === undefined ? undefined : stripVTControlCharacters(text));
  },
};

try {
  await session.bindExtensions({ mode: 'tui', uiContext });
  const enabled = extensions.length > 0;
  const initiallyOff = updates.at(-1) === undefined;
  if (enabled) {
    assert.ok(session.extensionRunner.getCommand('context'));
    await session.prompt('/context indicator');
  }
  const visible = updates.at(-1)?.includes('ctx') === true;
  const before = updates.length;
  await session.prompt('first turn');
  assert.ok(session.getLastAssistantText() === 'done');
  const status = (updates.at(-1) ?? '').replaceAll(',', '');
  const afterReply = updates.length;
  await session.compact();
  const unknown = updates.length > afterReply && updates.at(-1)?.includes('?') === true;
  const beforeDisable = updates.length;
  if (enabled) await session.prompt('/context indicator');
  const cleared = updates.length > beforeDisable && updates.at(-1) === undefined;
  const disabled = updates.length;
  await session.prompt('second turn');
  assert.ok(session.getLastAssistantText() === 'done');
  // Return only check results. Do not record status text or provider data.
  if (enabled) writeFileSync('indicator.trace', JSON.stringify({
    initiallyOff, visible, dialogs, footerChanges, foreignUpdates,
    // The loopback responder reports ten input tokens and two output tokens.
    reply: afterReply > before && status.includes('ctx') && /\b12\b/.test(status),
    capacity: /\b100(?:000|k)\b/i.test(status),
    threshold: /\b80(?:000|k|%)/i.test(status),
    unknown, cleared, staysOff: updates.slice(disabled).every(value => value === undefined),
  }));
} finally {
  session.dispose();
}
