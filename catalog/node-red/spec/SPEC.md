# Spec (generated; do not edit)

**Event-driven flow programming where users author flows of typed nodes in a browser editor and a Node.js runtime deploys, runs and journals them.**  (size M)

**Users:** flow_author: User who designs flows in the editor and deploys them to the runtime; api_client: External tool that reads or replaces the active flow configuration through the runtime API; node_developer: Developer who registers node types and credential definitions into the runtime; runtime_operator: Operator who runs Node-RED with settings for storage, context and safe mode

**Scope:** flow document structure: tabs, nodes, wires, groups, subflow definitions and config nodes; flow deployment: full, nodes, flows, load and reload deployment types with revision checks; node type registry: node sets, registered types, missing types and deprecated type handling; node runtime: message wiring, message id assignment, catch/status/complete handling and node close semantics; context stores: node, flow and global scopes with pluggable persistence and default-store fallback; credential store: encryption, key types, extraction, masking and cleanup rules; runtime events and audit journal emitted during deploys and node activity

**Out of scope:** editor UI screens, palette rendering, theme and language packs; individual bundled node types (function, mqtt, http and friends) beyond the generic node contract; authentication and user sessions of the editor API; projects git workflow, library and install management internals; external module dependency checks beyond the missing-modules deploy gate; multiplayer collaboration protocol

## flows (FLW) - Flow document model, tab/disabled semantics, deployment types, revision checking and start/stop ordering.
- **FlowConfig**: id, type, z, wires, links, disabled, name, env
- **FlowTab**: id, label, disabled, env, nodes
- **ConfigNode**: id, type, users
- States FlowConfig: stored -> loaded -> active -> stopped | safe_mode | missing_types
- `FLW-R01` A flow document is an array of node configuration objects; each object carries id, type, z (the containing tab) and wires or links arrays.
- `FLW-R02` A node belongs to exactly one flow tab through its z property; config nodes referenced by other nodes are hoisted into the global flow.
- `FLW-R03` A deploy of type "nodes" restarts only changed and removed nodes; type "flows" also restarts rewired and linked nodes; type "full" restarts everything.
- `FLW-R04` A change to global configuration forces the deployment type to "full" regardless of the requested type.
- `FLW-R05` A setFlows request carrying a rev different from the active revision is rejected with HTTP 409 version_mismatch before any change is applied.
- `FLW-R06` After a successful deploy the configuration is persisted to storage first and the returned revision becomes the new rev.
- `FLW-R07` A "reload" deployment reloads the stored configuration from storage without supplying a new flow array.
- `FLW-R08` The stored flows file is written with JSON pretty-printing by default or when projects are enabled unless flowFilePretty is disabled.
- `FLW-R09` A subflow template is stored as a config object of type "subflow"; instances reference it with type "subflow:<id>".
- `FLW-R10` Groups are editor organization only; they never become message-routing nodes and group membership is resolved before nodes start.
- `FLW-R11` When the configured runtime flow state is "stop", deploys still save and emit events but no flow is started.
- `FLW-R12` Start order is the global flow first, then each enabled tab flow; the global flow is always stopped last.
- `FLW-R13` A tab marked disabled is never instantiated on a full start and its nodes are skipped.
- `FLW-R14` Environment variables on tabs, groups, subflows and global config resolve hierarchically, with $parent keys traversing up to the global scope.

**Stories:**
- `FLW-UC01` [P1] Flow author deploys a new flow configuration (FLW-R03, FLW-R05, FLW-R06)
  - Given an active revision rev1, when the author posts flows with rev rev1, then the deploy succeeds and returns a new rev
  - Given an active revision rev1, when the author posts flows with a stale rev, then the API rejects with 409 version_mismatch
  - Given a deploy type of nodes, when only one node changed, then only that node is restarted
- `FLW-UC02` [P1] Flow author edits flows while runtime keeps running (FLW-R03, FLW-R04, FLW-R12)
  - Given running flows, when the author deploys type flows with a rewired node, then only affected nodes stop and start
  - Given running flows, when the new config changes a global-config node, then the deploy escalates to a full restart
- `FLW-UC03` [P2] Operator reloads flows from disk without a new config (FLW-R07, FLW-R06)
  - Given flows were edited on disk, when the API calls reload, then the stored configuration is loaded and validated
  - Given an invalid stored configuration, when reload runs, then validation rejects it before activation
- `FLW-UC04` [P2] Flow author disables a tab (FLW-R13, FLW-R12)
  - Given a disabled tab with nodes, when flows start, then no node of that tab is instantiated
  - Given a disabled node inside an enabled tab, when flows start, then that node is skipped but siblings start
- `FLW-UC05` [P3] Author configures runtime flow state stop (FLW-R11)
  - Given runtimeFlowState is stop, when a deploy completes, then flows are saved but nothing starts

## nodes (NOD) - Runtime node instances, message routing and cloning, error/status/complete handling and node lifecycle.
- **NodeInstance**: id, type, z, wires, name, disabled, alias, users
- **Message**: _msgid, payload, error, complete, topic, status
- States NodeInstance: created -> started -> receiving -> closed | stopped
- `NOD-R01` Every message received by a node is assigned a generated _msgid when it does not already have one.
- `NOD-R02` A node with no wires uses a no-op send; a node with exactly one wire on output 0 uses a single-message fast path.
- `NOD-R03` When one send call fans out to multiple destinations, the message is cloned for each send event after the first so destinations get independent copies.
- `NOD-R04` Messages in a single send batch that lack _msgid are all assigned the same generated message id.
- `NOD-R05` Sending a non-object value (string, number, boolean) logs a non-message-returned error and drops it instead of routing.
- `NOD-R06` An input handler that throws synchronously is caught and reported as a node error attached to the current message.
- `NOD-R07` Multiple input listeners on one node are each invoked per message; completion fires only when the expected done count is reached.
- `NOD-R08` node.error with a message first offers the error to catch nodes; only when no catch node handles it is an ERROR-level log written.
- `NOD-R09` Catch node selection prefers group-scoped catches, sorts by group distance then uncaught flag, and delivers a cloned message carrying error.source metadata.
- `NOD-R10` When the same source node produces an error whose count reaches 10, further catch delivery stops and a warning is logged.
- `NOD-R11` Status events propagate up the flow hierarchy to status nodes in scope and are emitted as node-status runtime events.
- `NOD-R12` Closing a node runs all registered close callbacks and resolves when they finish or the 15 second timeout elapses.
- `NOD-R13` A node removed by a deploy emits a node-status event containing only its id so the editor clears its status.

**Stories:**
- `NOD-UC01` [P1] Message flows through wired nodes (NOD-R01, NOD-R02, NOD-R03)
  - Given node A wired to node B, when A sends a message, then B receives it with a _msgid
  - Given A wired to B and C, when A sends once, then B and C each receive an independent clone
  - Given A has no wires, when A sends, then nothing is routed and no error is raised
- `NOD-UC02` [P1] Flow author adds error handling with catch nodes (NOD-R08, NOD-R09, NOD-R10)
  - Given a failing node and a catch node, when the node errors, then the catch node receives a cloned message with error.source
  - Given no catch node exists, when the node errors, then an ERROR log entry is written
  - Given the same node errors ten times in a loop, when count reaches 10, then catch delivery stops with a warning
- `NOD-UC03` [P2] Node developer handles async input completion (NOD-R06, NOD-R07)
  - Given an input handler with a done callback, when processing finishes, then done completes the message once
  - Given two input listeners, when both call done, then completion fires only after the expected count
  - Given a handler throws, when the input event fires, then the error is reported on the message
- `NOD-UC04` [P2] Node sets and clears status in the editor (NOD-R11, NOD-R13)
  - Given a node calls status, when the event propagates, then a node-status event reaches status nodes in scope
  - Given a node is removed by deploy, when stop finishes, then an id-only node-status event clears its status

## node-registry (REG) - Node type and node set registry, missing-type detection, deprecated types and deploy-time module dependency checks.
- **NodeSet**: id, name, version, types, icons, user
- **NodeTypeInfo**: type, id, name, version, module, enabled, palette_label
- States NodeSet: loaded -> enabled -> disabled | uninstalled
- States NodeTypeInfo: unknown -> registered -> deprecated | missing
- `REG-R01` Each node set registers its types under a set id; a type string resolves to exactly one node set.
- `REG-R02` Registering a constructor for an already-registered type throws an already-registered error.
- `REG-R03` During flow parse, any node type that is neither registered nor a resolvable subflow instance is collected into missingTypes.
- `REG-R04` A config containing missingTypes is saved, but the runtime reports state stop with error missing-types and does not start flows.
- `REG-R05` When a missing type is later registered, it is removed from missingTypes and flows auto-start once the list becomes empty.
- `REG-R06` Deprecated node types carry migration information so the editor can suggest the replacement module.
- `REG-R07` Credential definitions are registered per dashed type name and looked up when node credentials are extracted.
- `REG-R08` Node constructors may declare dynamicModuleList dependencies; when the check fails the deploy reports missing-modules and does not start.
- `REG-R09` Subflow definitions register as module types "subflow:<id>" so they are instantiable like regular node types.
- `REG-R10` A node set marked as usedBy-only is excluded from the editor palette configuration.
- `REG-R11` Registering a node constructor for a known set adds the type to that set's type list when the HTML parse missed it.

**Stories:**
- `REG-UC01` [P1] Runtime boots with installed node sets (REG-R01, REG-R10)
  - Given an installed node set, when the registry loads, then its types resolve to that set id
  - Given a set used only as a dependency, when palette config is generated, then its nodes are excluded
- `REG-UC02` [P1] Deploy references a node type that is not installed (REG-R03, REG-R04, REG-R05)
  - Given a flow using type foo:bar with no registered constructor, when parsed, then foo:bar enters missingTypes
  - Given missingTypes is non-empty, when start runs, then state stop with error missing-types is emitted
  - Given the missing module is later installed, when type-registered fires, then flows start automatically
- `REG-UC03` [P2] Node developer registers a new node type (REG-R02, REG-R07, REG-R08)
  - Given a type already registered, when a second constructor registers, then an error is thrown
  - Given a node with declared module dependencies, when dependencies fail to load, then deploy reports missing-modules
  - Given a node registers credentials, when credentials are extracted, then only declared keys are stored
- `REG-UC04` [P3] Subflow becomes instantiable (REG-R09)
  - Given a subflow definition, when it registers, then instances of type subflow:<id> resolve

## contexts (CTX) - Pluggable context stores with node, flow and global scopes, store selection syntax and deploy-time cleanup.
- **ContextStore**: name, module, is_default, opened
- **ContextEntry**: scope, key, store, value
- States ContextStore: configured -> opened -> closed | failed
- States ContextEntry: created -> updated -> deleted
- `CTX-R01` Three context scopes exist: node (keyed by node id within its flow), flow (keyed by tab id) and global.
- `CTX-R02` With no contextStorage plugins configured, a single in-memory store named memory serves all scopes as default.
- `CTX-R03` Configured stores come from settings.contextStorage plugins; the name "_" is reserved and cannot be overridden.
- `CTX-R04` A "default" entry may be an alias string pointing to another configured store; without a default the first configured store becomes default.
- `CTX-R05` A key prefixed with a store name selects that store; an unknown store name falls back to the default store and logs a warning once.
- `CTX-R06` Keys "$parent" and "$parent.<key>" traverse up the flow hierarchy; when no parent resolves the result is undefined.
- `CTX-R07` Context keys must be non-empty strings or arrays of non-empty strings; anything else throws "Invalid context key".
- `CTX-R08` Every deploy calls context.clean so entries belonging to removed flows and nodes are deleted from stores.
- `CTX-R09` A node's context object is created lazily on first use and deleted when the node closes.
- `CTX-R10` The global context is seeded from settings.functionGlobalContext and seed values fill results not found in the store.

**Stories:**
- `CTX-UC01` [P1] Node persists state across restarts via context (CTX-R01, CTX-R02, CTX-R09)
  - Given no plugins configured, when a node sets context, then the memory store holds it
  - Given a node closes, when close finishes, then its node context entries are deleted
- `CTX-UC02` [P1] Operator configures multiple context stores (CTX-R03, CTX-R04, CTX-R05)
  - Given two configured stores and a default alias, when a node writes with the default key, then the aliased store receives it
  - Given a key names an unconfigured store, when accessed, then the default store is used and a warning is logged once
- `CTX-UC03` [P2] Subflow node reaches parent context (CTX-R06)
  - Given a node inside a subflow, when it reads $parent.someKey, then the parent flow context is consulted
  - Given $parent resolves to no context, when read, then undefined is returned
- `CTX-UC04` [P2] Deploy removes stale context entries (CTX-R08)
  - Given a removed node had context entries, when the deploy completes, then its entries are deleted
- `CTX-UC05` [P3] Operator seeds global context at startup (CTX-R10)
  - Given functionGlobalContext defines keys, when global context initializes, then seeded values are available

## credentials (CRD) - Per-node credential store with encryption key management, extraction rules, masking and cleanup.
- **CredentialSet**: node_id, values, dirty
- **CredentialDefinition**: type, fields, secret
- States CredentialSet: empty -> populated -> dirty -> exported -> clean
- `CRD-R01` Credentials are stored per node id; ids equal to __proto__, constructor or prototype are refused on every access path.
- `CRD-R02` Credentials are encrypted with AES-256-CTR using a random 16-byte IV prepended in hex to the base64 ciphertext under a "$" key.
- `CRD-R03` The project key type uses a SHA-256 of a project-provided key; user uses _credentialSecret; system auto-generates and persists _credentialSecret; disabled stores plaintext.
- `CRD-R04` When encryption is enabled and stored credentials fail to decrypt, loading fails with credentials_load_failed; without projects enabled a warning is emitted and flows still load.
- `CRD-R05` The literal value "__PWRD__" marks an unchanged password field and is skipped, never persisted.
- `CRD-R06` An empty or whitespace-only credential value deletes that credential key and marks the store dirty.
- `CRD-R07` Credential extraction for regular nodes only writes keys declared in the type's registered credential definition.
- `CRD-R08` Subflow, tab and group nodes accept arbitrary credential keys; for subflows keys absent from the new set are deleted.
- `CRD-R09` The API returns password-type credentials only as has_<name> booleans; non-password fields are returned per the definition.
- `CRD-R10` On every deploy, credentials belonging to node ids absent from the new flow config are deleted.
- `CRD-R11` On export with encryption enabled, the whole cache is re-encrypted only when dirty; otherwise the previous encrypted blob is reused.
- `CRD-R12` A project flagged credentialSecretInvalid clears the flag once credentials decrypt successfully again.

**Stories:**
- `CRD-UC01` [P1] Flow author sets credentials on a node (CRD-R05, CRD-R06, CRD-R07)
  - Given a node with a password field, when the author submits __PWRD__, then the stored secret is unchanged
  - Given a credential field submitted empty, when extracted, then that key is deleted
  - Given a key not in the node's credential definition, when extracted, then it is ignored
- `CRD-UC02` [P1] Runtime persists encrypted credentials (CRD-R02, CRD-R03, CRD-R11)
  - Given encryption enabled and dirty credentials, when exporting, then the stored object is a single "$" encrypted blob
  - Given encryption disabled, when exporting, then credentials are stored in plaintext
  - Given clean credentials, when exporting, then the previously encrypted blob is reused without re-encryption
- `CRD-UC03` [P2] Editor reads safe credentials for display (CRD-R09)
  - Given a node with password and text credentials, when the API reads them, then only has_<password> and the text value are returned
  - Given a subflow node, when the API reads credentials, then every field is returned as has_<name>
- `CRD-UC04` [P2] Deploy removes orphaned credentials (CRD-R10)
  - Given a deleted node had stored credentials, when the new config deploys, then its credential entry is removed
- `CRD-UC05` [P3] Operator rotates the encryption key (CRD-R04, CRD-R12)
  - Given a wrong project key, when flows load, then credentials_load_failed is raised and the project is flagged invalid
  - Given the correct key is restored, when credentials decrypt, then the invalid flag clears

## events (EVT) - Runtime event journal, audit logging and the hook pipeline that wraps message routing.
- **RuntimeEvent**: id, payload, retain, timestamp
- **AuditEntry**: event, user, id, error
- States RuntimeEvent: emitted -> retained -> delivered | expired
- `EVT-R01` Mutating flow API calls emit audit entries naming the operation (flows.get, flows.set, flow.add, flow.update, flow.remove, credentials.get).
- `EVT-R02` A successful deploy emits a retained runtime-event with id runtime-deploy carrying the new revision.
- `EVT-R03` Runtime state transitions emit a retained runtime-event id runtime-state with payload state start, stop or safe plus error details.
- `EVT-R04` Missing types produce a retained runtime-state event with error missing-types listing the unresolved type names.
- `EVT-R05` Node status changes emit node-status events carrying node id and status; removal emits an id-only event to clear status.
- `EVT-R06` The send pipeline invokes hooks in order onSend, preRoute, preDeliver, postDeliver, onReceive, postReceive, onDone and onError around message routing.
- `EVT-R07` flows:starting, flows:started, flows:stopping and flows:stopped events bracket every start/stop with the config, deploy type and diff.
- `EVT-R08` A hook that returns an error aborts the send and reports the error back to the source node.
- `EVT-R09` Every node input receive passes through onReceive and postReceive hooks before and after the handler runs.

**Stories:**
- `EVT-UC01` [P1] Operator observes deploy lifecycle events (EVT-R02, EVT-R03, EVT-R07)
  - Given a successful deploy, when it completes, then a retained runtime-deploy event carries the new revision
  - Given flows stop and start, when each phase runs, then flows:stopping and flows:started bracket the deploy
- `EVT-UC02` [P1] Editor detects missing node types (EVT-R04, EVT-R03)
  - Given a flow references an uninstalled type, when start is attempted, then a retained runtime-state event lists missing-types
- `EVT-UC03` [P2] Node developer wraps message routing with hooks (EVT-R06, EVT-R08, EVT-R09)
  - Given a registered onSend hook, when a node sends, then the hook fires before routing
  - Given a hook returns an error, when a message is sent, then routing aborts and the source node reports the error
- `EVT-UC04` [P2] Auditor reviews flow API operations (EVT-R01)
  - Given an authenticated client deploys flows, when the call completes, then an audit entry records flows.set with the deployment type
  - Given a failed flow update, when it throws, then the audit entry records the error code

## Non-functional
- `NF01` Every node close during a deploy is raced against a 15-second timeout so a stuck node cannot block the stop phase indefinitely.
- `NF02` Flow document ids used as map keys are rejected when equal to __proto__, constructor or prototype to prevent prototype pollution.
- `NF03` All mutating flow API calls (setFlows, addFlow, updateFlow, deleteFlow) are serialized through a single mutex so deploys cannot interleave.
- `NF04` Write operations on the flow file copy the existing file to a backup path before writing a temporary file that is renamed into place.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream node-red/node-red at commit 74e5baae25d17a706f1b0220304e8d2915ef07c6 (version 5.0.10 monorepo, packages under @node-red).
- `A02` Coverage targets the runtime packages (@node-red/runtime, registry, storage); the editor-client package is excluded.
- `A03` Where upstream code documents behavior only in comments, the spec records the documented intent rather than proving it with tests.

## Constraints
- **team**: Node-RED community (node-red/node-red under the OpenJS Foundation)
- **deadline**: na: community open-source project without a fixed delivery deadline
- **budget_monthly**: na: self-hostable open-source codebase; cost is limited to the operator's own infrastructure
- **infra_allowed**: ['node.js runtime', 'local filesystem or pluggable context stores (memory, redis, mongodb)', 'smtp or webhook endpoints reachable by flows']
- **infra_forbidden**: ['proprietary hosted control plane required for the runtime', 'non-node.js runtime for flow execution']

## Technical plan
- **runtime**: Node.js process (@node-red/runtime) executing flows; admin API served by @node-red/editor-api on Express
- **editor**: browser editor (@node-red/editor-client) plus palette registry (@node-red/registry and @node-red/nodes)
- **storage**: pluggable stores: local filesystem JSON (default), memory, or external context stores such as redis/mongodb
- **api**: HTTP admin/runtime API under /flows, /nodes, /contexts, /credentials with revision-checked deploys
- `D01` The active flow set is a single JSON document deployed atomically with revision checks
  - because: the editor and API clients need a consistent snapshot; partial deploys apply only the addressed tabs/nodes (FLW-R04, FLW-R08)
  - rejected: per-node incremental persistence without a deploy boundary
  - accepted_loss: a rejected deploy leaves the previous configuration fully intact but unsaved edits are lost
  - revisit_when: hot-reload of individual nodes without full deploys becomes a requirement
- `D02` Credentials are encrypted at rest with a key from runtime settings and masked in every API response
  - because: flows and credentials are readable through the admin API; secrets must never round-trip in clear (CRD-R05, CRD-R08)
  - rejected: plaintext credential storage relying on filesystem permissions only
  - accepted_loss: losing the credential key makes stored secrets unrecoverable
  - revisit_when: operators need external secret-manager integration beyond env-provided keys
- `D03` Context stores are pluggable: in-memory default with file, redis and mongodb backends selected by settings
  - because: flows need shared state across restarts but deployments vary; the store contract stays identical (CTX-R01, CTX-R05)
  - rejected: a single hard-coded persistence backend
  - accepted_loss: behavior differs subtly per backend (capacity, TTL support)
  - revisit_when: a backend cannot honor the store contract and needs a new adapter
- `D04` Deploys tolerate missing node types by loading placeholder nodes flagged as missing
  - because: flows authored on machines with extra node sets must still load on minimal installs; the gap is surfaced, not fatal (REG-R06, REG-R08)
  - rejected: rejecting any deploy that references unregistered types
  - accepted_loss: flows can run degraded until the missing modules are installed
  - revisit_when: safe-mode enforcement needs to block missing types entirely
- `D05` Editor and runtime share one Node.js process; the editor is static assets served by the runtime
  - because: a flow tool should start with a single command and no separate frontend deploy (constraints.infra_allowed)
  - rejected: separate editor and runtime services
  - accepted_loss: editor and runtime share the process lifecycle and event loop
  - revisit_when: headless runtime-only deployments need to strip editor assets

## Data model
- **FlowTab**: id, label, disabled, env, nodes
  - z -> NodeInstance (one-to-many)
  - config.flows membership -> FlowConfig (many-to-one)
- **FlowConfig**: id, type, z, wires, links, disabled, name, env
- **ConfigNode**: id, type, users
  - type -> NodeTypeInfo (many-to-one)
- **NodeInstance**: id, type, z, wires, name, disabled, alias, users
  - z -> FlowTab (many-to-one)
  - type -> NodeTypeInfo (many-to-one)
  - users -> ConfigNode (many-to-many)
  - node_id -> CredentialSet (one-to-many)
- **NodeSet**: id, name, version, types, icons, user
  - NodeSet.types membership -> NodeTypeInfo (one-to-many)
- **NodeTypeInfo**: type, id, name, version, module, enabled, palette_label
- **Message**: _msgid, payload, error, complete, topic, status
- **ContextStore**: name, module, is_default, opened
  - store -> ContextEntry (one-to-many)
- **ContextEntry**: scope, key, store, value
  - store -> ContextStore (many-to-one)
- **CredentialSet**: node_id, values, dirty
  - node_id -> NodeInstance (many-to-one)
- **CredentialDefinition**: type, fields, secret
  - type -> NodeTypeInfo (many-to-one)
- **RuntimeEvent**: id, payload, retain, timestamp
- **AuditEntry**: event, user, id, error
  - id -> RuntimeEvent (many-to-one)

## Contracts
- Contract `runtime_api` [http] flows -> api_client -> editor_browser (FLW-R01, FLW-R04, FLW-R08, FLW-R10, NOD-R01, NOD-R04)
  - idempotency: deploys carry a revision and are rejected when stale; reads return the last committed config (FLW-R04, FLW-R09)
- Contract `event_bus` [event] nodes -> events -> editor_browser (EVT-R01, EVT-R02, EVT-R04, EVT-R05, EVT-R07)
  - idempotency: every emitted event gets a unique id; retained events are replayed to late subscribers (EVT-R02, EVT-R05)
  - on_failure: non-retained events are dropped for offline subscribers; delivery errors are journaled as audit entries without blocking node execution (EVT-R04, EVT-R07)
- Contract `context_store` [queue] contexts -> nodes (CTX-R01, CTX-R02, CTX-R04, CTX-R06, CTX-R08)
  - idempotency: context get/set is keyed by scope+key+store; writes are last-write-wins per key (CTX-R02, CTX-R04)
  - on_failure: when the configured store fails, operations fall back to the default in-memory store and the failure is surfaced (CTX-R06, CTX-R08)
- Contract `credential_access` [http] credentials -> nodes (CRD-R03, CRD-R05, CRD-R06, CRD-R08, CRD-R10)
  - idempotency: credential reads decrypt per access; API responses expose only masked values (CRD-R06, CRD-R08)

---
Gate status: OK
