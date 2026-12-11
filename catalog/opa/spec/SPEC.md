# Spec (generated; do not edit)

**General-purpose policy engine that compiles and evaluates Rego policies over JSON data, serves decisions over HTTP and distributes signed policy bundles.**  (size L)

**Users:** api_client: Authenticated caller of the OPA HTTP API that submits queries, data and policy writes; admin_client: Privileged caller allowed to modify policy modules and data documents; authz_policy_author: Author of the authorization decision policy that controls server request access; bundle_service: Upstream control plane that serves signed policy bundles to OPA; operator: Deployer who configures authentication, storage backends, plugins and decision logs

**Scope:** Rego policy modules: packages, rules, functions, compile-time validation and conflicts; Query evaluation over data documents with input, results, errors and partial evaluation; Versioned HTTP API for data, policies, compilation, bundles and status; Server authentication (bearer tokens) and policy-based authorization of API requests; Bundle download, signature verification, activation and status reporting; Decision logging with masking and dropping of events; Storage backends (in-memory, disk, remote) with transactions and change triggers

**Out of scope:** WASM and other non-Go evaluation targets and their runtime details; The complete catalog of built-in functions; only their contract is described; Formatter, linter, REPL and CLI/TUI interaction details; Language-specific SDK bindings beyond the core Go SDK contract; Bundle signing key management and PKI operations themselves

## policies (POL) - Rego policy modules, packages, compile-time validation and module lifecycle over the policy API.
- **PolicyModule**: path, package, content, parsed
- **Rule**: name, package, body
- `POL-R01` Every rule belongs to a package declared by the module; the package path forms part of the module identity.
- `POL-R02` A module write is rejected when the Rego content fails parsing, compilation or type checking; nothing is partially loaded.
- `POL-R03` Upserting a module at an existing package path replaces the previous module atomically.
- `POL-R04` Deleting a module removes only that package's policies; data documents under the same path prefix are untouched.
- `POL-R05` Rules must be safe; variables that are unbound or unsafe cause the module to be rejected at compile time.
- `POL-R06` Calls to functions or builtins absent from the active capabilities set are rejected at compile time.
- `POL-R07` When complete rules for the same document produce different values, evaluation reports a conflict instead of silently choosing one.
- `POL-R08` print() calls are stripped from modules unless print statements are explicitly enabled on the server.
- `POL-R09` With path-scoped credentials configured, writes outside the owned path prefixes are rejected.
- `POL-R10` The policy listing returns each module's package, raw content and parse status for inspection.

**Stories:**
- `POL-UC01` [P1] Admin deploys a new policy module (POL-R02, POL-R03, POL-R05, POL-R10)
  - Given no module at package authz, when admin upserts valid Rego, then the module compiles and appears in the listing
  - Given a module with a syntax error, when admin upserts it, then the write fails with an error and no module is stored
- `POL-UC02` [P2] Admin removes a policy module (POL-R04)
  - Given an active module, when admin deletes it, then its package rules stop applying while data under the prefix remains
- `POL-UC03` [P3] Author debugs rules with print statements (POL-R08)
  - Given print() calls in a query module, when print statements are disabled, then the calls are erased before evaluation

## evaluation (EVA) - Rego query evaluation over data documents, inputs, results, errors and partial evaluation.
- **Query**: path, query_text, input
- **ResultSet**: expressions, bindings, value
- `EVA-R01` Each query executes against a single consistent snapshot of data and policies inside one transaction.
- `EVA-R02` The optional input document is exposed to rules as 'input'; when absent, 'input' is undefined.
- `EVA-R03` Results contain one result set per query expression carrying bindings and evaluated values.
- `EVA-R04` A query that is undefined yields an empty result set with HTTP 200, not an error.
- `EVA-R05` Compile, type and builtin failures during evaluation are returned as structured errors with stable codes.
- `EVA-R06` With strict-builtin-errors enabled, builtin errors fail the query; otherwise builtin errors may behave as undefined.
- `EVA-R07` A package path in the request URL selects which rule document under the data tree is evaluated.
- `EVA-R08` The compile endpoint returns the compiled query plan for a path or raw query without executing it.
- `EVA-R09` Partial evaluation with unknowns returns a residual query plus the known support document for client-side enforcement.
- `EVA-R10` Rules may define functions that are evaluated lazily only when invoked with arguments.
- `EVA-R11` Evaluation is deterministic: identical data, policies, query and input always produce identical results.

**Stories:**
- `EVA-UC01` [P1] Caller asks for a decision at a data path (EVA-R01, EVA-R02, EVA-R04, EVA-R07, EVA-R11)
  - Given an active allow policy and request input, when the caller queries the path, then the result contains the evaluated value
  - Given a path with no matching rule, when the caller queries it, then an empty result set is returned
- `EVA-UC02` [P1] Caller submits an ad-hoc query with input (EVA-R02, EVA-R03, EVA-R05)
  - Given a raw Rego query and JSON input, when the caller posts it, then results carry bindings and values
  - Given a query calling an unknown builtin, when evaluated, then a structured error is returned
- `EVA-UC03` [P2] Operator requests partial evaluation (EVA-R08, EVA-R09)
  - Given a query with declared unknowns, when compiled partially, then a residual query and support document are returned

## api-server (SRV) - Versioned HTTP API surface, request authentication, policy-based authorization and operational endpoints.
- **Request**: method, path, params, headers, body, identity
- **Route**: method, path, handler
- `SRV-R01` The HTTP API exposes versioned endpoints for data documents, policy modules, compilation, bundles and status under /v1 with legacy /v0 aliases.
- `SRV-R02` When token authentication is configured, requests without a valid bearer token are rejected with 401.
- `SRV-R03` Every authenticated request is authorized by evaluating the configured authorization decision (default data.system.authz.allow) over request metadata.
- `SRV-R04` The authorization input includes method, path, query params, headers, parsed body when present and caller identity.
- `SRV-R05` An authorization result of true or an object with allowed true passes; allowed false returns 401 carrying the reason.
- `SRV-R06` An undefined authorization decision is treated as server misconfiguration (500), never as implicit allow.
- `SRV-R07` Path-scoped credentials restrict data and policy writes to owned path prefixes; writes outside are rejected.
- `SRV-R08` PATCH on a data path applies document patch operations atomically inside one transaction.
- `SRV-R09` Health endpoints respond without authentication and report overall system health.
- `SRV-R10` The status endpoint exposes plugin and policy activation state for operational inspection.
- `SRV-R11` Request bodies larger than the configured limit are rejected with 413 in v2-compatible mode.
- `SRV-R12` Prometheus metrics are exposed only when metrics are enabled in the server configuration.

**Stories:**
- `SRV-UC01` [P1] Client submits a query to the data API (SRV-R01, SRV-R03, SRV-R04, SRV-R05)
  - Given a valid token and an allow policy returning true, when the client queries /v1/data/x, then the result is returned
  - Given an allow policy returning {allowed: false, reason: 'denied'}, when the client queries, then 401 with the reason is returned
- `SRV-UC02` [P1] Admin writes a data document (SRV-R02, SRV-R07, SRV-R08)
  - Given a valid admin token, when a PUT writes a document under an owned path, then the document is stored and a revision returned
  - Given path-scoped credentials, when a write targets a path outside the scope, then it is rejected
- `SRV-UC03` [P2] Operator inspects health and status (SRV-R09, SRV-R10, SRV-R12)
  - Given the server is running, when an unauthenticated caller hits /health, then a healthy status is returned

## bundles (BND) - Bundle download from control planes, signature verification, atomic activation and status reporting.
- **Bundle**: name, source, revision, etag, state
- **BundleSource**: name, service, resource, polling
- States Bundle: pending -> activating -> activated | failed
- `BND-R01` Each configured bundle names a source service, a resource path and optional polling parameters.
- `BND-R02` Bundle content is downloaded as a tar.gz archive containing Rego modules and data documents.
- `BND-R03` Downloaded bundles are verified against .signatures.json signatures when signature verification is configured.
- `BND-R04` A bundle without signatures is rejected when a signing block makes signatures mandatory.
- `BND-R05` A verified bundle activates atomically, replacing the active policies and data as one snapshot.
- `BND-R06` Activation failure preserves the last successfully activated bundle and records the error in status.
- `BND-R07` Polling uses ETag/If-None-Match semantics so unchanged revisions are not downloaded again.
- `BND-R08` Delta bundles carry only the files that changed relative to the previously activated revision.
- `BND-R09` Activation status, last successful activation time and errors are exposed through the status API.
- `BND-R10` Persisted bundle caches on disk let OPA serve the last good bundle after restart before revalidation.

**Stories:**
- `BND-UC01` [P1] Operator configures a bundle source (BND-R01, BND-R02, BND-R05, BND-R09)
  - Given a configured bundle service, when OPA polls it, then the downloaded policies and data become active atomically
  - Given activation fails, when status is queried, then the error and last successful activation are visible
- `BND-UC02` [P1] Control plane publishes a signed bundle update (BND-R03, BND-R04, BND-R07)
  - Given a new signed revision, when the etag changes, then the bundle is downloaded, verified and activated
  - Given an unchanged etag, when polling runs, then no download occurs
- `BND-UC03` [P2] Tampered or unsigned bundle is rejected (BND-R03, BND-R04, BND-R06)
  - Given a bundle whose signature does not verify, when activation runs, then it is rejected and the previous bundle stays active
  - Given a bundle without signatures under mandatory signing, when activation runs, then it is rejected

## decision-logs (LOG) - Decision log events for evaluated queries, with masking, dropping, batching and retry semantics.
- **DecisionEvent**: decision_id, timestamp, req, res, metrics
- `LOG-R01` Each evaluated decision can emit a log event containing a unique decision id, input, result and metrics.
- `LOG-R02` A mask_decision Rego query is applied to redact input and result fields before the event is written.
- `LOG-R03` A drop_decision query discards matching decisions entirely so they are never logged.
- `LOG-R04` Log events are buffered in memory and uploaded in batches to the configured decision log service.
- `LOG-R05` Upload failures are retried with backoff; buffered events are not silently dropped on transient errors.
- `LOG-R06` The log type and trigger mode are configurable per deployment, covering query, bundle and all decision kinds.
- `LOG-R07` A local decision log plugin writes events as JSON lines to a file when configured.

**Stories:**
- `LOG-UC01` [P1] Every query decision is logged with masking (LOG-R01, LOG-R02, LOG-R04)
  - Given decision logging enabled, when a query is evaluated, then an event with decision id, input, result and metrics is buffered
  - Given a mask_decision query, when the event is written, then masked fields are redacted
- `LOG-UC02` [P2] Decisions matching drop_decision are skipped (LOG-R03)
  - Given a drop_decision predicate matching health checks, when such a query runs, then no event is emitted
- `LOG-UC03` [P2] Log service outage buffers events (LOG-R04, LOG-R05)
  - Given the log service is unreachable, when events are produced, then they stay buffered and upload retries on recovery

## storage (STO) - Storage backend abstraction for data documents and policy modules with transactions, revisions and change triggers.
- **Transaction**: id, snapshot
- **Backend**: type, config
- **Document**: path, value, revision
- `STO-R01` All storage backends implement a common interface for reading, writing, listing and deleting documents by path.
- `STO-R02` Writes are grouped in transactions that give readers a consistent snapshot of the store.
- `STO-R03` Backends support change triggers that notify watchers so caches are invalidated when remote writes occur.
- `STO-R04` Deleting a path removes the document subtree rooted at that path.
- `STO-R05` Writes return the new revision or etag, enabling optimistic concurrency checks by callers.
- `STO-R06` Policy modules and data documents share the same backend but live under distinct namespaces.
- `STO-R07` The default backend is in-memory; disk and HTTP remote backends are selected through configuration.
- `STO-R08` Data documents are stored and returned as JSON values keyed by hierarchical path.

**Stories:**
- `STO-UC01` [P1] Server stores and reads data transactionally (STO-R01, STO-R02, STO-R05, STO-R08)
  - Given a PUT of a JSON document, when committed, then subsequent reads in a new transaction see the new value and revision
  - Given a transaction in progress, when a reader queries, then it sees the last committed snapshot
- `STO-UC02` [P2] Remote backend change invalidates local cache (STO-R03)
  - Given a remote backend, when another node writes, then watchers are notified and cached state is refreshed
- `STO-UC03` [P3] Operator selects a storage backend (STO-R06, STO-R07)
  - Given a configured disk backend, when the server starts, then documents persist across restarts while policies stay namespaced

## Non-functional
- `NF01` Evaluation is pure and deterministic; identical data, policies, query and input yield identical results.
- `NF02` Every query reads data and policies from a single consistent snapshot (transactional isolation).
- `NF03` Decision log events carry enough context (input, result, metrics) to reproduce a decision.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream open-policy-agent/opa at commit 11b78e244ddd2283e2b7786993c9c3e987e35d36 on the main branch.
- `A02` Coverage is partial; CLI/REPL, formatter/linter, WASM target and per-language SDKs are not extracted.
- `A03` Both v0 and v1 HTTP endpoints exist; rules describe shared domain behavior unless an endpoint difference matters.

## Constraints
- **team**: Open Policy Agent community (Apache-2.0, CNCF graduated project)
- **deadline**: na: ongoing policy engine
- **budget_monthly**: na: single Go binary, no required managed services
- **infra_allowed**: ['single Go binary as CLI, library or HTTP server', 'in-memory or disk storage backends', 'remote storage and bundle distribution over HTTP(S)', 'decision log plugins (stdout, file, HTTP)']
- **infra_forbidden**: ['mandatory relational database', 'mandatory message broker']

## Technical plan
- **language**: Go
- **framework**: OPA server + Rego compiler/evaluator as a single Go module
- **backend**: policy engine serving HTTP API (/v1, /v0), CLI and embeddable library from one binary
- **storage**: pluggable storage interface: in-memory default, disk, and HTTP remote backends with transactions
- **distribution**: signed policy+data bundles downloaded over HTTP(S) with ETag polling and atomic activation
- **plugins**: bundle, discovery, decision-logs, status, server and REST plugins loaded via plugin interface
- **decision_logs**: buffered upload to configured log service, file JSON-lines, or masked/dropped via Rego queries
- `D01` OPA ships as one Go binary usable as CLI, library and HTTP server
  - because: constraints allow a single binary with no mandatory services; NF01 requires the same deterministic evaluator everywhere
  - rejected: separate compiler service and thin client
  - accepted_loss: large binary surface and in-process resource limits
  - revisit_when: server workloads need horizontal scaling beyond one process
- `D02` Policies are Rego compiled to AST with parse, type and capability checks before activation
  - because: NF01 purity and POL-R02/R05/R06 demand compile-time rejection of unsafe or unknown-builtin rules
  - rejected: interpreting arbitrary scripting languages at query time
  - accepted_loss: policy authors must learn Rego and capabilities
  - revisit_when: a workload cannot be expressed in Rego within latency budgets
- `D03` Storage is a pluggable interface with in-memory, disk and remote HTTP backends behind one contract
  - because: deployments range from sidecar to gateway; constraints infra_allowed permits remote storage over HTTP
  - rejected: a single fixed embedded database
  - accepted_loss: remote backends need change triggers (STO-R03) to invalidate caches
  - revisit_when: remote storage latency breaks NF02 snapshot consistency guarantees
- `D04` Policies and data distribute as signed bundles activated atomically as one snapshot
  - because: BND-R05 plus NF02 require readers to see a consistent policy+data set; ETag polling avoids re-downloads
  - rejected: per-document pushes to each OPA instance
  - accepted_loss: bundle publishers must package and sign releases
  - revisit_when: sub-second policy propagation becomes a hard requirement

## Data model
- **PolicyModule**: path, package, content, parsed
- **Rule**: name, package, body
- **Query**: path, query_text, input
- **ResultSet**: expressions, bindings, value
- **Request**: method, path, params, headers, body, identity
- **Route**: method, path, handler
- **Bundle**: name, source, revision, etag, state
  - source -> BundleSource (many-to-one)
- **BundleSource**: name, service, resource, polling
  - source -> Bundle (one-to-many)
- **DecisionEvent**: decision_id, timestamp, req, res, metrics
- **Transaction**: id, snapshot
- **Backend**: type, config
- **Document**: path, value, revision

## Contracts
- Contract `decision-api` [http] API clients -> api-server -> evaluation -> policies -> storage (SRV-R01, SRV-R03, EVA-R01, EVA-R11, STO-R02)
  - idempotency: queries are read-only and deterministic; identical inputs yield identical results
  - on_failure: na: synchronous http
- Contract `policy-write` [http] api-server -> policies -> storage (POL-R02, POL-R03, SRV-R08)
  - idempotency: module upserts at the same package path replace atomically; PATCH applies document ops in one transaction
  - on_failure: failed writes leave the previous snapshot untouched
- Contract `bundle-sync` [http] Bundle service -> bundles (BND-R03, BND-R05, BND-R06, BND-R07)
  - idempotency: ETag/If-None-Match polling plus revision check activates each bundle revision once
  - on_failure: activation failure preserves the last good bundle and records the error in status
- Contract `decision-logging` [event] evaluation -> decision-logs (LOG-R01, LOG-R02, LOG-R04, LOG-R05)
  - idempotency: each decision carries a unique decision_id; mask/drop queries decide what is emitted
  - on_failure: upload failures retry with backoff; buffered events are not silently dropped
- Contract `storage-change-watch` [event] storage -> policies (STO-R03, STO-R05)
  - idempotency: change triggers fire per revision; watchers reload caches idempotently
  - on_failure: watchers resubscribe; stale cache entries expire with the snapshot

---
Gate status: OK
