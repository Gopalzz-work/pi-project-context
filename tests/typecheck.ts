import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'bun';

// Resolve the same Pi installation as the offline tests without installing a second SDK.
const sdk = '@earendil-works/pi-coding-agent';
const pkg = resolve(process.env['PI_TEST_PACKAGE'] ?? join(homedir(), '.pi/agent/install/releases/1.10.0/node_modules', sdk));
const root = resolve(import.meta.dirname, '..');
const build = join(root, 'build');
mkdirSync(build, { recursive: true });
writeFileSync(join(build, 'pi-types.json'), JSON.stringify({
  compilerOptions: {
    paths: {
      [sdk]: [join(pkg, 'dist/index.d.ts')],
      '@earendil-works/pi-tui': [resolve(pkg, '../pi-tui/dist/index.d.ts')],
    },
    typeRoots: [resolve(pkg, '../../@types')],
  },
}));
// Keep Bun globals out of the extension's own compiler environment.
const extension = join(root, 'extension/tsconfig.json');
const tests = join(build, 'test-types.json');
const hostTypes = resolve(pkg, '../../bun-types');
const cache = process.env['BUN_INSTALL_CACHE_DIR'] ?? join(homedir(), '.bun/install/cache');
const bunTypes = process.env['PI_BUN_TYPES'] ??
  (existsSync(join(hostTypes, 'index.d.ts')) ? hostTypes : join(cache, 'bun-types@1.4.5@@@1'));
if (!existsSync(join(bunTypes, 'index.d.ts'))) {
  throw Error('Set PI_BUN_TYPES to the bun-types 1.4.5 directory containing index.d.ts');
}
writeFileSync(tests, JSON.stringify({
  extends: extension,
  files: [resolve(bunTypes, 'index.d.ts')],
}));
for (const project of [extension, join(root, 'tests/tsconfig.json')]) {
  const result = spawnSync(['tsc', '-p', project], { stdout: 'inherit', stderr: 'inherit' });
  if (result.exitCode !== 0) process.exit(result.exitCode);
}
