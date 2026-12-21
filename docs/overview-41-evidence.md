# Production overview (#41)

Windows, Pi 1.10.0, Node 26.15.1, Bun 1.5.0. Run `bun test tests/integration/overview.test.ts`.

- Before implementation (`37d8e21`), the direct inspector opened. `/context` used a native list instead of the overlay in all three states.
- With `51c370b`, the first check compared full labels across widths. Pi shortens the ranked rows. The probe now checks the category name and the accent on the focus marker.
- PASS: one test, 16 Bun assertions. The probe used the production command and picker in a Pi SDK session. It checked empty, small and oversized states, dark and light themes, and resize from 120 × 48 to 30 × 10 and back.
- The loopback reply gave 12 tokens in a 100,000-token window. The overview showed 99,988 remaining. The probe checked the bar labels, ranked shares, alphabetical sort, `/` search, category selection, inspector, Back and Esc.
- Native Pi and Pi with the extension each sent three identical corresponding requests. The last turn checked history after dismissal. Project settings stayed byte-identical. No agent settings, MCP or project compaction document appeared.
- PASS: focused Oxlint 1.98.0 and `bun tests/typecheck.ts`.

The probe supplies terminal dimensions and keys to the component. It does not test a physical terminal, Linux, command collisions, stale usage or post-compaction usage. It checks the Usage option, not its destination.
