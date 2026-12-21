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
actions, project isolation, native saves, exposure, privacy, replay, summary routing and failure recovery.
Do not use live credentials or publish request bodies.

Run `actionlint` from the repository root for workflow changes. CI runs actionlint 1.7.12 in a
separate Ubuntu job. It verifies the release archive against the pinned SHA-256 digest before extraction.
When you update actionlint, update the version and digest together in [ci.yml](../.github/workflows/ci.yml).
Review [the native matrix](advanced-50-evidence.md), [transport evidence](transport.md) and [overview probe](overview-41-evidence.md).

## Interactive check before release

Start Pi 1.10.0 in a disposable, trusted project directory. Step 4 writes project settings there.
Use a separate disposable agent directory, synthetic settings and loopback endpoints only.
Load one copy of `extension/index.ts`. Repeat on Windows and Linux.

1. Open `/context` before chat. Check the unknown and empty states. Resize and change theme.
2. After a synthetic tool turn, search the inspector. Verify the result order and redaction. Return with Back.
3. Compare retained requests. Check the usage and compaction views. Toggle the indicator without replacing the footer.
4. Cancel a draft, then save a reversible setting once. Check the path, restart in that directory and reset it.
5. Verify the selected summary model and separate approval. Refuse a different provider and check for no fallback.
6. Exit without sending extra prompts. Check request counts, project documents and agent settings. Record only sanitized results.
