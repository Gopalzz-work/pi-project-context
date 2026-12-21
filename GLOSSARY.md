# pi-project-context

Each project can use its own Pi resources and summary model without changing other projects.

## Language

**Project**:
The launch directory whose project settings Pi uses. Starting Pi in a subdirectory can select a different project.

**Resource**:
A package, extension, MCP server, tool, skill, prompt template or theme that a user can select.

**Filter**:
A project rule that changes which resources Pi loads or exposes. It is not a security boundary.

**Draft**:
A proposed set of project changes that has not yet been saved.

**Compaction model**:
The model that summarizes earlier conversation history. It can differ from the chat model that answers the user.

**Follow chat model**:
The default choice that leaves compaction to Pi.

**Session override**:
A temporary choice of compaction model that takes precedence over the project choice for one session.

## Request inspection

**Configured resource**:
A resource selected by the effective combination of user and project settings.

**Loaded resource**:
A resource available in the running Pi instance. Its presence does not mean its description was sent to a model.

**Prepared payload**:
The content a provider adapter has prepared for a request. Serialization and delivery can still change or fail.

**Captured request**:
The provider request content observed at a known stage of delivery. Capture alone does not confirm receipt by the endpoint.

**Token distribution**:
The estimated contribution of each content category to one request. Content that cannot be attributed to a category remains unclassified.

**Context occupancy**:
The estimated share of the active model's context window in use. It is distinct from cumulative usage.

**Reported usage**:
Token counts returned by a provider for a response, including cache counts when available.
