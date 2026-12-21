# Verify plain Pi

CI uses Node.js 26.15.1. For local checks, use Node.js 22.19 or later, Pi 1.10.0, Bun, TypeScript and Node type declarations.
For a nonstandard Pi installation set `PI_TEST_PACKAGE` to the absolute Pi package folder
that contains `package.json` and `dist`. The default is the Pi 1.10.0 installation under the user's home.

Run from the repository root:

```sh
bunx oxlint@1.98.0 -c .oxlintrc.json --deny-warnings --report-unused-disable-directives extension tests
bun tests/typecheck.ts
bun test tests/integration
```

Use TypeScript 7.0.2. Set `PI_BUN_TYPES` to the folder that contains `bun-types` 1.4.5's `index.d.ts`
if the package is not in the Pi host's node_modules or the default Bun cache.
Oxlint rejects warnings, unused disable directives, explicit `any`, casts and non-null assertions.
The type check generates SDK paths in ignored `build/`. It checks the extension without Bun globals,
then checks all TypeScript tests, fixtures and the verification script with Bun declarations.
CI rejects skipped tests and requires at least 19 passing cases.
The suite runs real Pi processes against disposable settings and loopback servers. It checks menu
actions, filtering, project isolation, replay, skill loading, summary routing and failures.
Do not use live credentials or publish request bodies. The workflow runs the same checks on Windows and Linux.

## Interactive check before release

In a trusted checkout, run `pi -e ./extension/index.ts` without a second installed copy.
Open `/context`. Check the seven groups, search and theme selection. Stage a tool filter and cancel it.
Check `/context status`. Select another compaction model, apply it and check that the chat model did not change.
Restore **Follow chat model**. Exit without sending prompts. Repeat on each target OS.
Record any keyboard or display issues. RPC tests do not replace this check.
