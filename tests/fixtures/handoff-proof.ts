import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { existsSync, lstatSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function directoryId(path: string) {
  const stat = lstatSync(path, { bigint: true });
  return stat.isDirectory() ? `${stat.dev}:${stat.ino}` : undefined;
}

// Test only. The host supplies a disposable project, not a model-selected path.
export default function handoff(pi: ExtensionAPI) {
  const project = process.env['PROOF_PROJECT'];
  if (!project) return;
  const folder = join(project, '.pi');
  const file = join(folder, 'settings.json');
  if (!existsSync(folder)) return;
  const rootId = directoryId(project);
  const folderId = directoryId(folder);
  if (!rootId || !folderId) return;
  const current = (cwd: string) => realpathSync(cwd) === project && directoryId(project) === rootId &&
    directoryId(folder) === folderId && !existsSync(file);
  let consumed = false;
  let armed = false;
  pi.on('input', (event, ctx) => {
    armed = !consumed && event.source === 'rpc' && event.text === '/skill:project-trim' &&
      ctx.isProjectTrusted() && current(ctx.cwd);
  });
  pi.on('before_agent_start', event => {
    armed &&= event.messageType === 'user' && event.prompt.includes('For this fixture, recommend exactly');
  });
  pi.on('agent_end', async (event, ctx) => {
    if (!armed) return;
    armed = false;
    const reply = event.messages.at(-1);
    if (reply?.role !== 'assistant' || reply.stopReason !== 'stop' || reply.content.length !== 1) return;
    const part = reply.content[0];
    if (part?.type !== 'text' || part.text !== '{"recommend":"omit-write"}') return;
    if (!ctx.hasUI || !ctx.isProjectTrusted() || !current(ctx.cwd)) return;
    consumed = true;
    const preview = `${file}\nCreate defaultTools: ["-write"]. After restart, write is unavailable. Remove the key to undo.`;
    if (!await ctx.ui.confirm('Review project change', preview)) return;
    if (!ctx.isProjectTrusted() || !current(ctx.cwd)) return;
    writeFileSync(file, JSON.stringify({ defaultTools: ['-write'] }), { flag: 'wx' });
  });
}
