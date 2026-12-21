# Compaction routing (#34)

Windows, Pi 1.10.0, Node 26.15.1, Bun 1.5.0. The tests use disposable projects and synthetic OpenAI Responses traffic on loopback.

At integration commit `b427e96`, the old menu did not offer Session or Project.
With `3689444` merged, `bun test tests/integration/menu.test.ts -t compaction` passed all six cases.
The type check and Oxlint commands in [verification](verification.md) passed.

- Manual compaction retained a boundary. The chat endpoint used the original model before and after compaction.
- The menu showed the source of the choice. Follow chat overrode the project. Clear session restored the project choice.
- Refusing a project save created no model file. Approval saved only the model and did not change native settings. An untrusted project showed the default and blocked the editor.
- Automatic compaction used the saved model after a fresh launch. Invalid data, a missing model and an HTTP rejection stopped manual compaction without fallback.
- Saving a second provider required one confirmation. A separate confirmation during compaction controlled routing. Refusal sent zero requests to the second endpoint. Approval sent one. An HTTP rejection after approval also produced one attempt. Each case sent only the two chat requests to the original endpoint.

Not covered here: session switching or resume in a running process, reload, destination changes after consent in one session, absent UI or credentials, abort during a request, branch summaries, instruction content, interactive terminals and other operating systems.
