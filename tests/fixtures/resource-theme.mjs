import { readFileSync, writeFileSync } from 'node:fs';

const { DefaultResourceLoader } = await import(process.env.PROBE_SDK);
const theme = new URL('./modes/interactive/theme/dark.json', process.env.PROBE_SDK);
const name = 'sample-night';
if (process.argv[2] === 'create') {
  const base = JSON.parse(readFileSync(theme, 'utf8'));
  writeFileSync('extras/night.json', JSON.stringify({ ...base, name }));
}
const loader = new DefaultResourceLoader({
  cwd: process.cwd(), agentDir: process.env.PI_CODING_AGENT_DIR,
});
await loader.reload();
const loaded = loader.getThemes().themes.some(item => item.name === name);
if (loaded !== (process.argv[2] === 'loaded')) throw Error('Unexpected project theme state');
