import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const counter = process.argv[2];
appendFileSync(counter, 'S');
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  let result;
  if (method === 'initialize') {
    result = {
      protocolVersion: params.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: 'sample', version: '1' },
    };
  } else if (method === 'tools/list') {
    appendFileSync(counter, '1');
    result = { tools: [{ name: 'pulse', description: 'Count one pulse', inputSchema: { type: 'object' } }] };
  } else {
    result = {};
  }
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}
