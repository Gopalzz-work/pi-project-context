// Node loads the installed SDK, not Bun's implementation of Node internals.
const { createAgentSession, ModelRuntime, SessionManager, DefaultResourceLoader } =
  await import(process.env.PROBE_SDK);
const [, , file, phase, extension] = process.argv;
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
  additionalExtensionPaths: extension ? [extension] : [],
});
await resourceLoader.reload();
const { session } = await createAgentSession({
  modelRuntime, model, resourceLoader, sessionManager, thinkingLevel: 'off',
});
// Keep the current menu script separate from the provider and history checks.
function inspection() {
  const steps = ['Tools (', 'Search', 'read', 'Cancel'];
  let status = false;
  return {
    uiContext: {
      getAllThemes: () => [],
      async select(_title, options) {
        const prefix = steps.shift();
        const choice = options.find(option => option.startsWith(prefix));
        if (!choice || (choice === 'Cancel' && !options.some(option => option.startsWith('read ·')))) {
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
      if (steps.length) throw Error('Incomplete menu visit');
      status = false;
      await session.prompt('/context status');
      if (!status) throw Error('Missing resource status');
    },
  };
}

try {
  const menu = inspection();
  await session.bindExtensions({ mode: 'rpc', uiContext: menu.uiContext });
  await session.prompt(`${phase} turn`);
  if (session.getLastAssistantText() !== 'done') throw Error('No final answer');
  if (phase === 'first') {
    if (extension) await menu.visit();
    await session.prompt('live turn');
    if (session.getLastAssistantText() !== 'done') throw Error('No live answer');
  }
} finally {
  session.dispose();
}
