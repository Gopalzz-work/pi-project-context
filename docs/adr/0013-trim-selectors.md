# 0013: Resolve project-trim selectors before confirmation

## Status

Proposed

## Context

A tool name can identify a single built-in tool or one of several capabilities in an extension.
Pi can load an extension even when its tools are absent from `defaultTools`.

## Decision

Bind the preview to explicit `plugin:`, `tool:`, `mcp:` and `skill:` selectors from the user's command.
Keep bare MCP names compatible. The model can echo the selection, not supply paths or patches.
Resolve plugin ownership from loaded commands and tools. Use the exact file for both filtering and replay checks.
Require the native confirmation and trusted save from [ADR 0009](0009-native-project-overrides.md).

## Alternatives

Disabling a plugin or server to remove one tool can also remove unrelated capabilities.
Writing a global filter would change other projects. A relative skill path can match both
`.pi` and `.agents`. Changing a project package string to an object can enable files outside the manifest.
Adding a tool modifier to an empty selection can enable the built-in defaults.

## Consequences

An unsupported target prevents the entire preview. Some resources are advice only.
See [project trim](../configuration.md#project-trim) for the supported scope and undo steps.
