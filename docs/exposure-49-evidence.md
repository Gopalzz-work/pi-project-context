# MCP exposure checks (#49)

> Follow-up on integration/26: 4 focused cases passed on Windows and Ubuntu WSL. The initial results below describe earlier revisions.

Windows, Pi 1.10.0, Responses loopback, integration base `51c370b`.
Run `bun test tests/integration/exposure.test.ts`. One test passed. Three failed.
The type check and Oxlint passed.

- The project saved and reset a server policy and an individual tool policy independently.
  It preserved the other server, the other tool choice and the inherited file.
  The editor did not show the inherited deferred policy.
- Before discovery, the inspector and endpoint agreed on the server instruction and the
  direct declaration. The other two tools had no individual declaration.
  After Disable and a clean restart, no marker remained. The server received no requests.
- Codemode API discovery returned a description and a parameter name. Deferred search
  returned a description and added a declaration with the parameter. Both descriptions
  remained in the next input. The inspector showed the correct paths but did not identify
  either result as discovery. Neither operation called the MCP tools.
- With the server disabled, a file result with a matching description remained a tool
  result. The editor did not warn that earlier messages can retain descriptions.

The file result is a negative control, not a replay of a saved conversation.
RPC does not verify terminal layout. The inspector observes prepared data, not delivery.
