# Local history (#45): initial verification

> Follow-up on integration/26: 4 focused cases passed on Windows and Ubuntu WSL. The initial results below describe earlier revisions.

To reproduce the initial results, use a disposable copy of the code at `51c370b`.
Copy `tests/integration/aggregate.test.ts` from `41635c4` to the same path in that copy.
Run `bun test tests/integration/aggregate.test.ts` on Windows.
The fixture uses Pi 1.10.0, disposable projects and a synthetic loopback provider.

- PASS: With persistence off by default, two user turns made two requests.
  The counts directory contained no files.
- FAIL: Three tests stopped at the missing **Local history** option in
  `/context diff`. This run does not verify the actions or storage format.
- PASS: Oxlint and `bun tests/typecheck.ts` (see [verification](verification.md)).

Run the focused tests again after implementation. Each visit starts a new Pi
process. A visit without turns must make zero requests. A file read adds one
request to the two user turns. Only the turn after **Enable** should persist.
The tests count one Messages category per saved observation. They check
project isolation, clearing, disabling, incomplete observations and numeric
storage. They do not establish the retention limit, delta accuracy or
compatibility across models and estimators.
