import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';

// Node loads the installed SDK, not Bun's implementation of Node internals.
const { createAgentSession, ModelRuntime, SessionManager, DefaultResourceLoader } =
  await import(process.env.PROBE_SDK);
const [, , file, phase, ...extensions] = process.argv;
const sessionManager = SessionManager.open(file);
if (phase === 'branch') {
  const answer = sessionManager.getEntries().find(entry =>
    entry.type === 'message' && entry.message.role === 'assistant' && entry.message.stopReason === 'stop');
  if (!answer) throw Error('Missing branch point');
  sessionManager.branch(answer.id);
}
const modelRuntime = await ModelRuntime.create();
const model = modelRuntime.getModel('offline', 'probe');
if (!model) throw Error('Synthetic provider not configured');
const resourceLoader = new DefaultResourceLoader({
  cwd: process.cwd(), agentDir: process.env.PI_CODING_AGENT_DIR,
  additionalExtensionPaths: extensions,
});
await resourceLoader.reload();
const { session } = await createAgentSession({
  modelRuntime, model, resourceLoader, sessionManager, thinkingLevel: 'off',
});
// Keep the current menu script separate from the provider and history checks.
function inspection() {
  const steps = ['Resources', 'Search', 'read', 'Cancel', 'Search', 'read', 'Cancel', 'Cancel'];
  let status = false;
  return {
    uiContext: {
      getAllThemes: () => [],
      async select(_title, options) {
        const prefix = steps.shift();
        const choice = options.find(option => option.startsWith(prefix));
        if (!choice || (choice === 'Cancel' && steps.length === 4 && !options.some(option => option.startsWith('read ·'))) ||
            (choice === 'Cancel' && steps.length === 1 && !options.some(option => option.startsWith('tools[')))) {
          throw Error('Missing inspection option');
        }
        return choice;
      },
      async input() {
        if (steps.shift() !== 'read') throw Error('Unexpected search');
        return 'read';
      },
      notify(message) {
        status = message.startsWith('Active tools (');
      },
    },
    async visit() {
      await session.prompt('/context');
      await session.prompt('/context inspect');
      await session.prompt('/context diff');
      if (steps.length) throw Error('Incomplete menu visit');
      status = false;
      await session.prompt('/context status');
      if (!status) throw Error('Missing resource status');
    },
  };
}

try {
  const menu = ['first', 'second', 'branch'].includes(phase) ? inspection() : undefined;
  await session.bindExtensions(menu ? { mode: 'rpc', uiContext: menu.uiContext } : {});
  if (phase === 'evidence') {
    const names = session.getAllTools().map(tool => tool.name);
    appendFileSync('registry.trace', createHash('sha256').update(JSON.stringify(names)).digest('hex') + '\n');
  }
  await session.prompt(`${phase} turn`);
  if (phase === 'reject') {
    if (session.messages.at(-1)?.stopReason !== 'error') throw Error('Expected provider failure');
  } else if (session.getLastAssistantText() !== 'done') throw Error('No final answer');
  if (phase === 'compact') await session.compact();
  if (phase === 'first') {
    if (menu && extensions.length) await menu.visit();
    await session.prompt('live turn');
    if (session.getLastAssistantText() !== 'done') throw Error('No live answer');
  }
} finally {
  session.dispose();
}
