import { getAgentDir, type ExtensionAPI, type ExtensionCommandContext } from '@earendil-works/pi-coding-agent';
import { describeModel, pickModel, registerCompaction, type Selection } from './compaction.ts';
import { evidence, observe } from './capture.ts';
import { indicator } from './pressure.ts';
import { settings } from './editor.ts';
import { preferences } from './preferences.ts';

async function resources(pi: ExtensionAPI, ctx: ExtensionCommandContext) {
  const rows = [
    ...pi.getAllTools().map(t => `${t.name} · tool · ${t.exposure}`),
    ...pi.getCommands().map(c => `${c.name} · ${c.source}`),
    ...pi.getMcpServers().map(s => `${s.name} · MCP`),
    ...ctx.mode === 'tui' ? ctx.ui.getAllThemes().map(t => `${t.name} · theme`) : [],
  ];
  let search = '';
  for (;;) {
    const action = await ctx.ui.select('Loaded resources · read only · not a request', [
      'Search', 'Back', 'Cancel', ...rows.filter(row => row.toLowerCase().includes(search)),
    ]);
    if (!action || action === 'Cancel' || action === 'Back') return action;
    if (action === 'Search') search = (await ctx.ui.input('Search loaded resources') ?? '').toLowerCase();
  }
}

export function plainContext(pi: ExtensionAPI) {
  const history = observe(pi);
  const meter = indicator(pi);
  let model: Selection;
  registerCompaction(pi, () => model);
  pi.on('session_start', (_event, ctx) => {
    try {
      model = preferences(getAgentDir(), ctx.cwd).compactionModel;
    } catch {
      model = null;
    }
  });

  return async (ctx: ExtensionCommandContext, args: string) => {
    if (/^trim(?:\s|$)/.test(args)) {
      ctx.ui.notify('Session trim is retired. Use native project settings and restart Pi.', 'info');
      return;
    }
    if (args === 'status') {
      ctx.ui.notify(`Active tools (${pi.getActiveTools().length}) · Compaction: ${describeModel(model)}`, 'info');
      return;
    }
    let page = args;

    for (;;) {
      if (!page) page = (await ctx.ui.select('Project context', ['Inspect', 'Resources', 'Settings', 'Compaction model', 'Indicator', 'Cancel']))?.toLowerCase() ?? 'cancel';
      if (page === 'indicator') return meter.toggle(ctx);
      if (page === 'settings') { await settings(pi, ctx); return; }
      if (page === 'inspect') {
        const item = history.latest();
        const choice = await ctx.ui.select(item ? evidence(item) : 'No captured request · unavailable', [
          'Cancel', 'Back', 'Clear captures', ...item?.segments.map(s => `${s.path} · ${s.bytes} B · ${s.text}`) ?? [],
        ]);
        if (choice === 'Clear captures') { history.clear(); continue; }
        if (choice !== 'Back') return;
      } else if (page === 'resources') {
        if (await resources(pi, ctx) !== 'Back') return;
      } else if (page === 'compaction model' || page === 'compaction') {
        model = await pickModel(ctx, model);
        return;
      } else return;
      page = '';
    }
  };
}
