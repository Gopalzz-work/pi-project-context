import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { captureHistory } from '../../extension/capture.ts';
import { openProject } from '../../extension/project.ts';
import { withHost } from '../fixtures/pi-host.ts';

const marker = 'synthetic-value-54';

for (const [label, entry] of Object.entries({
  apiToken: { apiToken: marker },
  auth: { auth: marker },
  'environment container': { serverEnv: { value: marker } },
  passphrase: { passphrase: marker },
  'passphrase assignment': { text: `passphrase=${marker}` },
  'passphrase option': { text: `client --passphrase ${marker}` },
  'nested auth': { arguments: JSON.stringify({ auth: marker }) },
  'client secret flag': { text: `client --client-secret ${marker}` },
  'bearer token flag': { text: `client --bearer-token ${marker}` },
  'nested headers': { arguments: JSON.stringify({ body: JSON.stringify({ headers: { Custom: marker } }) }) },
  id_token: { id_token: marker },
  'command-line password': { text: `client --password ${marker}` },
  'JSON-encoded headers': { arguments: JSON.stringify({ headers: { 'X-Custom': marker } }) },
})) {
  test(`capture masks ${label} before retention`, () => {
    const history = captureHistory();
    history.record({ input: [{ text: 'ordinary-text-54' }, entry] }, 'offline/probe', 'openai-responses');
    const retained = JSON.stringify(history.all());
    expect(retained.includes('ordinary-text-54')).toBe(true);
    expect(retained.includes(marker)).toBe(false);
  });
}

for (const [label, server] of Object.entries({
  'command argument': { command: 'node', args: ['--token', marker] },
  'passphrase option': { command: 'node', args: ['--passphrase', marker] },
  'client secret option': { command: 'node', args: ['--client-secret', marker] },
  'bearer token option': { command: 'node', args: ['--bearer-token', marker] },
  'URL password alias': { url: `http://127.0.0.1:8080/mcp?pwd=${marker}` },
  'URL query': { url: `http://127.0.0.1:8080/mcp?token=${marker}` },
})) {
  test(`project rejects a new MCP token in a ${label} before writing`, async () => {
    await withHost(async ({ cwd, agent }) => {
      const project = openProject(cwd, agent, () => true);
      project.mcp['mcpServers'] = { sample: server };
      expect(project.preview().includes(marker)).toBe(false);
      expect(() => project.save()).toThrow();
      expect(existsSync(join(cwd, '.pi'))).toBe(false);
    });
  });
}
