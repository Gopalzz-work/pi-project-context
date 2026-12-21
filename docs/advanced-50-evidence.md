# Advanced JSON and visual controls (#50)

Windows, Pi 1.10.0, Node 26.15.1, Bun 1.5.0. The tests use temporary agent and project directories, synthetic values and loopback only.

## Field map

Use each path in the [versioned matrix](../tests/native-1.10.0.json) with the table below.
The matrix gives the exact constraints, scope and rule for each path.
The [native rules](native-coverage.md) give the merge order, exceptions and activation requirements for each rule.

| Document | Project | Restricted | Global only | Unsupported | Total nodes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Settings | 158 | 7 | 8 | 16 | 189 |
| MCP | 50 | 10 | 2 | 2 | 64 |

Counts include containers, references, items and branches. They are not counts of distinct menu entries.
The [contract tests](../tests/integration/native-contract.test.ts) check every node against the installed schemas and the extension.
They reject simulated additions, constraint changes and scope changes.
The examples must reach all 225 writable nodes through the validation API.
The visual tests use the same examples to select real controls, approve once per document and compare the entire saved configuration.
They do not start Pi with the resulting execution settings.

| Matrix path or rule | Visual control and reset | Merge and activation |
| --- | --- | --- |
| Settings except resource, package and selection rules | Open Settings. Follow property names through groups. Use Edit for text and numbers. Select booleans, constants and enum values directly. Use Reset or Reset group. | Merge objects recursively. Project scalars and ordinary lists replace inherited values. Restart to check loaded values. See the sensitive rule before changing commands or session paths. |
| Model maps and other dynamic objects | Use Add key and the exact key. Edit the value or its fields. Reset the entry or group. | Model overrides apply per token count after the scope merge. Check the selected model on restart. |
| Resource, selection and package rules | Open Resources, then Edit resources. Add or remove items. Open Package filters for the object form. Reset removes the override. Empty list writes an explicit array. | Combine resource paths. Apply tool modifiers in order. Matching packages can replace or filter inherited packages. Restart to verify removals. |
| MCP server branches 0 and 1 | Add stdio or Add HTTP. Select the server, then Edit. Use the named groups for OAuth, headers and environment. Reset the server to remove the replacement. | A complete definition replaces the inherited connection. Restart to check discovery. The tests do not execute the example commands or authenticate. |
| MCP branch 2, exposure and automatic codemode | Select an inherited server. Use Enable, Disable or Edit. Use Add key for tool patterns. Reset removes the override. Select autoEnableCodemode at the root. | A narrow override keeps the inherited connection. Check exposure and codemode after restart. |
| Array items, alternatives and shared definitions | Use the parent list, scalar choice or server variant. Follow each reference at its use site. Reset the owning field. | Use the rule of the referring field. |
| Global-only and unsupported rows | No writable visual control. The tests reject project trust and HTTP provider authentication in JSON. | Do not infer support from an existing value. |

The [RPC tests](../tests/integration/advanced.test.ts) check editor text before and after visual edits, resets, masked arguments, inherited data isolation, unknown field retention and warnings.
They check cancellation, parse errors, schema errors and conflicting options. Invalid input must return to the parent menu with the prior draft.
A fresh process reads each approved example in the two round-trip tests.

## Verification and limits

Run the [local lint and type checks](verification.md), then:

```sh
bun test tests/integration/native-contract.test.ts tests/integration/advanced.test.ts
```

Local Windows result: 12 passed, 0 failed. The evidence host rejects a simulated Pi 1.10.1 manifest.
This tests the host version gate, not extension behavior on another Pi release. All other versions remain unverified.

The tests validate whole-document resets and selected visual resets, not individual reset and restart effects for every field.
These tests do not cover all option combinations or interactive terminal rendering.
They do not show whether unknown nested fields survive a parent replacement.
[CI at `69cf36f`](acceptance-54.md) also ran both test files on Ubuntu 24.04.
A saved value does not prove runtime activation. This is not a claim of full native support.
