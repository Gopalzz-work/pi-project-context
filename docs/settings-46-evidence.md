# General settings: #46 verification

> Follow-up on integration/26: 6 focused cases passed on Windows and Ubuntu WSL. The initial results below describe earlier revisions.

Base: `integration/26` at `5c177c3`. Target: [Pi 1.10.0 matrix](../tests/native-1.10.0.json).
Run `bun test tests/integration/settings.test.ts`. Each command starts Pi with a disposable agent directory and project. The tests send no chat prompt.

## Initial result

One case passed. Reset showed the inherited and effective values separately from the loaded `quietStartup` override. Cancel kept the override.

Five cases failed. The menu lacked `compaction`, `defaultModel` and `editorPaddingX`. The menu did not explain the global-only restriction. These failures block verification of the later steps in each case.

## Matrix review

- The tests target `compaction.reserveTokens`, sibling preservation, restart, reset, and rejection of a negative count. They do not change the summary model.
- One approval covers text, number, enum and boolean inputs: `defaultModel`, `editorPaddingX`, `steeringMode` and `hideThinkingBlock`. A separate case declines approval.
- The safety case checks menu options for all four global-only keys: `defaultProjectTrust`, `selfUpdateCommand`, `deviceId` and `httpProxy`. It checks the disposable user file and the approved project file.
- Missing evidence: list editing (`enabledModels`), dynamic keys (`modelThinkingLevels` and `compaction.modelOverrides`), independent threshold precedence, restricted and early-read settings, remaining scalar and nested fields, union variants, invalid combinations and per-field activation. These tests do not establish full schema coverage.
