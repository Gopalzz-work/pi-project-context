import { getAgentDir, type ExtensionAPI, type ExtensionContext } from '@earendil-works/pi-coding-agent';
import { display, openProject, type Project } from './project.ts';
import { inert } from './capture.ts';

export function draft(ctx: ExtensionContext) {
  if (!ctx.isProjectTrusted()) {
    ctx.ui.notify('Project trust is required. No project files were read.', 'warning');
    return undefined;
  }
  return openProject(ctx.cwd, getAgentDir(), () => ctx.isProjectTrusted());
}

export async function confirmDraft(ctx: ExtensionContext, project: Project) {
  const preview = project.preview();
  if (!preview) {
    ctx.ui.notify('No changes.', 'info');
    return false;
  }
  if (!await ctx.ui.confirm('Save these project changes?', preview)) return false;
  project.save();
  ctx.ui.notify('Saved · pending restart. Verify the loaded values in a new Pi process.', 'info');
  return true;
}

export async function settings(pi: ExtensionAPI, ctx: ExtensionContext) {
  const project = draft(ctx);
  if (!project) return;
  const inherited = project.defaults['quietStartup'] ?? false;
  const active = pi.getSettings().quietStartup ?? false;
  for (;;) {
    const value = project.settings['quietStartup'];
    const title = `${inert(project.folder)}/settings.json\nInherited: ${display(inherited)} · project: ${display(value)}\n` +
      `Effective after restart: ${display(value ?? inherited)} · loaded: ${display(active)}`;
    const choice = await ctx.ui.select(title, ['quietStartup', 'Preview', 'Cancel']);
    if (choice === 'Preview') return confirmDraft(ctx, project);
    if (choice !== 'quietStartup') return;
    const next = await ctx.ui.select('Suppress the startup banner?', ['true', 'false', 'Reset to inherited', 'Back']);
    if (next === 'Reset to inherited') delete project.settings['quietStartup'];
    if (next === 'true' || next === 'false') project.settings['quietStartup'] = next === 'true';
  }
}
