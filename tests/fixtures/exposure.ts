import { serve } from 'bun';

export const markers = {
  direct: { name: 'pulse49', description: 'DIRECT49_DESC', parameter: 'direct49Field' },
  codemode: { name: 'cycle49', description: 'CODE49_DESC', parameter: 'code49Field' },
  deferred: { name: 'delay49', description: 'DEFER49_DESC', parameter: 'defer49Field' },
};

export function exposureServer() {
  const counts = { requests: 0, lists: 0, calls: 0 };
  const server = serve({
    hostname: '127.0.0.1', port: 0,
    async fetch(request) {
      counts.requests++;
      if (request.method !== 'POST') return new Response(null, { status: 405 });
      const { method, id, params } = await request.json();
      if (id === undefined) return new Response(null, { status: 202 });
      function reply(result: unknown) { return Response.json({ jsonrpc: '2.0', id, result }); }
      if (method === 'initialize') return reply({
        protocolVersion: params.protocolVersion, capabilities: { tools: {} },
        serverInfo: { name: 'fixture49', version: '1' },
      });
      if (method === 'tools/list') {
        counts.lists++;
        return reply({ tools: Object.values(markers).map(({ name, description, parameter }) => ({
          name, description,
          inputSchema: { type: 'object', properties: { [parameter]: { type: 'number' } } },
        })) });
      }
      if (method === 'tools/call') counts.calls++;
      return Response.json({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Unknown method' } });
    },
  });
  return { counts, url: `http://127.0.0.1:${server.port}/mcp`, close: () => server.stop(true) };
}
