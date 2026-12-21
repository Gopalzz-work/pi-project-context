import { getAgentDir, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import { join } from 'node:path';
import { inert, object } from './capture.ts';
import { draft } from './editor.ts';
import { key, preferences, readConfig } from './preferences.ts';

export async function migrate(ctx: ExtensionContext) {
  const project = draft(ctx);
  if (!project) return;
  const agent = getAgentDir();
  const old = preferences(agent, ctx.cwd);
  const file = join(agent, 'pi-context', key(old.root) + '.json');
  const revision = readConfig(file);
  const inherited = project.servers['mcpServers'];
  const local = project.mcp['mcpServers'];
  const existing = object(local) ? local : {};
  const matches = new Map<string, () => void>();
  const notes = [`Launch: ${inert(project.root)}`, `Legacy scope: ${inert(old.root)}`];
  if (old.root !== project.root) notes.push('Nested launch: review the legacy parent scope before converting.');
  if (!revision) notes.push('No legacy data.');
  const model = old.compactionModel;
  if (model) {
    if (project.context['compactionModel'] !== undefined) notes.push('Conflict: native compaction choice exists.');
    else if (ctx.modelRegistry.getAvailable().some(m => m.api !== 'pi-virtual' && `${encodeURIComponent(m.provider)}/${m.id}` === model)) {
      matches.set(`Compaction model · ${inert(model)} · no provider consent`, () => { project.context['compactionModel'] = model; });
    } else notes.push('Unsupported compaction model.');
  }
  const names = Object.keys(object(inherited) ? inherited : {}).filter(name => /^[\w-]+$/.test(name));
  for (const [id, enabled] of old.saved) {
    const name = names.find(n => key('server', n) === id);
    if (enabled || !name) {
      notes.push(enabled ? 'Unsupported: an enabled legacy choice is not a native override.' :
        'Ambiguous: no exact inherited server match.');
    } else if (Object.hasOwn(existing, name) || old.managed.some(entry => entry.id === id)) {
      notes.push(`Conflict: MCP ${name} already managed. Keep the native value.`);
    } else {
      matches.set(`MCP ${name} · disable on restart`, () => {
        const current = project.mcp['mcpServers'];
        project.mcp['mcpServers'] = { ...(object(current) ? current : {}), [name]: { enabled: false } };
      });
    }
  }
  const selected = new Set<string>();
  for (;;) {
    const options = [...matches.keys()].map(label => `${label} ${selected.has(label) ? '[x]' : '[ ]'}`);
    const choice = await ctx.ui.select(notes.join('\n'), [...options, 'Preview', 'Cancel']);
    if (!choice || choice === 'Cancel') return;
    if (choice === 'Preview') break;
    const label = [...matches.keys()][options.indexOf(choice)];
    if (!label) return;
    if (selected.has(label)) selected.delete(label);
    else selected.add(label);
  }
  for (const label of selected) matches.get(label)?.();
  const preview = project.preview();
  if (!preview || !await ctx.ui.confirm('Convert selected preferences?', preview)) return;
  if (readConfig(file) !== revision) throw Error('Legacy revision changed');
  project.save();
  ctx.ui.notify('Saved. Restart to verify. Legacy data is unchanged.', 'info');
}
