# 0011: Restore inheritance by removing a reviewed override

## Status

Proposed

## Context

A project save can change native files shared with other editors.
The [startup specification](../specs/2026-12-16-project-startup.md) requires undo
without replacing unrelated settings or copying inherited credentials.

## Decision

For [spec #26](https://github.com/Gopalzz-work/pi-project-context/issues/26), keep ADR 0009's trusted native saves.
Target the launch directory, even in a nested project. Remove only the selected override
from the current draft. Compare every source revision with the reviewed revision before saving.
If another editor changed an entry, stop and require a fresh review.

Private signatures cannot describe changes from other editors. Read legacy preferences only
during explicit migration. Never require those signatures to edit or reset a native setting.

## Alternatives

- Keep only private runtime filters. They do not change the next startup.
- Restore a whole file snapshot. That could undo unrelated edits.

## Consequences

A reset restores current inheritance. It does not restore a previous local value.
Replacement is per file; recovery after a write error is best effort.
See [startup tests](../../tests/integration/startup.test.ts).
