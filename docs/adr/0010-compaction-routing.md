# 0010: Keep compaction separate from chat

## Status

Proposed

## Context

The [plain Pi specification](../specs/2026-12-16-plain-pi.md) requires a separate
summary model without changing the model that replies to the user.

## Decision

Keep the [current hook](../../extension/compaction.ts). Pass Pi's prepared history,
instructions and abort signal to Pi's compaction function. Use the registry for the
selected provider. Cancel if that selection fails or cannot be resolved.

For [spec #26](https://github.com/Gopalzz-work/pi-project-context/issues/26), resolve the session override first.
An explicit Follow chat model bypasses the project choice. Clearing the override restores that choice.
Read only the provider and model from the trusted launch directory's `.pi/project-context.json`.
Without a choice, follow chat. An invalid choice must stop compaction.

A shared project can name a provider without the user's knowledge. Before routing history to
a different provider, require direct consent for that destination. Reset consent on a change of
destination or session. Without UI or approval, cancel. Do not retry with the chat model.

## Alternatives

- Always follow chat. This is the existing default, but gives no separate choice.
- Switch the chat model. The [plain Pi decision](0008-plain-pi.md) excludes this approach.

## Consequences

The selected provider receives history. The user may need to choose another model
before compaction can continue. [Menu tests](../../tests/integration/menu.test.ts)
check routing and the absence of a second provider request after failure.
