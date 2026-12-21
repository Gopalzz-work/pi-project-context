# 0012: Observe preparation without changing requests

## Status

Proposed

## Context

[Spec #26](https://github.com/Gopalzz-work/pi-project-context/issues/26) needs inspection without an extra tool, service or prompt.
A [loopback control](../provider-evidence.md) changed the serialized model after preparation.

## Decision

Use public Pi events. Return no replacement. Keep bounded masked records in session memory.
Keep opt-in numerical history separate. Treat HTTP responses as status evidence, not proof of exact content.
Use native project documents instead of runtime filtering. Require direct native review for a fixed recommendation.

## Alternatives

A proxy or launcher would change the deployment boundary. Rebuilding a request from inventory can charge absent tools.
Neither approach meets the plain Pi requirement of ADR 0008.

## Consequences

The inspector cannot establish exact delivery, reconstruct hidden context or cover every transport.
A user must restart to verify some changes. A tool description in history can outlive its declaration.
