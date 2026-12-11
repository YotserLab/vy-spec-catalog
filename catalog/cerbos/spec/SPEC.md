# Spec (generated; do not edit)

**Policy decision point that evaluates YAML policies over principal, resource and action tuples and returns allow/deny effects or query filters via gRPC and HTTP.**  (size L)

**Users:** api_client: Application service that calls Check and Plan endpoints to authorize requests; admin_client: Caller of the Admin API that manages policies, schemas and store revisions; policy_author: Author of Cerbos policy YAML files (resource, principal, derived roles, role policies); operator: Deployer who configures storage backends, audit logging, TLS and server endpoints

**Scope:** Policy kinds, validation, compilation and store revisions for Cerbos YAML policies; Decision evaluation: roles, derived roles, CEL conditions, deny precedence, scopes and plan filters; gRPC engine API, HTTP gateway, Admin API, Playground API and AuthZEN endpoint; Audit and decision logging with masking, filters and file/Kafka/Hub backends; Policy store backends (disk, git, database, blob, overlay) with reload and purge

**Out of scope:** The cerbosctl CLI and Hub SaaS control plane internals; Client SDKs for specific languages beyond the protobuf contract; CEL standard library details; only the condition contract is described; Deployment manifests, Helm charts and infrastructure provisioning

## policies (POL) - Cerbos policy document kinds, validation, compilation, scoping and lifecycle in the policy store.
- **Policy**: api_version, kind, version, scope, disabled, rules
- **Rule**: actions, effect, roles, condition
- **DerivedRoles**: name, definitions
- States Policy: enabled -> disabled
- `POL-R01` Every policy declares apiVersion api.cerbos.dev/v1; other versions are rejected.
- `POL-R02` Policy kinds are resource, principal, derived roles, role, export variables and export constants; unknown kinds are rejected.
- `POL-R03` Policies are validated and compiled at load or write time; invalid definitions are rejected with errors, never partially loaded.
- `POL-R04` A disabled policy stays stored but is ignored during evaluation.
- `POL-R05` Principal policies match requests by principal id pattern and can carry their own rules per action.
- `POL-R06` Resource policies are keyed by resource kind and version; the version is mandatory.
- `POL-R07` Rule actions accept explicit action names or the '*' wildcard.
- `POL-R08` Rule conditions are CEL expressions evaluated with principal, resource and request variables in scope.
- `POL-R09` Derived roles compute extra role memberships for a principal from attributes via CEL expressions or name matching.
- `POL-R10` Role policies declare allowActions per role and may inherit parentRoles recursively as a narrowing constraint.
- `POL-R11` Scoped policies use dot-separated scope chains evaluated from the most specific scope up to the root.
- `POL-R12` A policy may declare a JSON schema that validates principal and resource attributes at evaluation time.
- `POL-R13` Duplicate policies for the same kind, version and scope are rejected as conflicts.
- `POL-R14` Every accepted policy set is indexed into an immutable store revision that becomes the active snapshot.

**Stories:**
- `POL-UC01` [P1] Author deploys a resource policy (POL-R01, POL-R02, POL-R03, POL-R06, POL-R14)
  - Given valid resource policy YAML, when it is added to the store, then it compiles into the active revision
  - Given a policy with an unknown kind, when it is loaded, then it is rejected with a validation error
- `POL-UC02` [P2] Admin disables a misbehaving policy (POL-R04)
  - Given an active policy, when admin disables it, then evaluation ignores it while it remains listed
- `POL-UC03` [P2] Author models tenant overrides with scopes (POL-R11, POL-R13)
  - Given policies at scopes acme.corp and root, when a request carries scope acme.corp, then evaluation walks the chain most-specific first

## evaluation (EVA) - Authorization decision evaluation over principal, resource and action tuples, including scopes and query planning.
- **CheckRequest**: principal, resource, actions, aux_data
- **Decision**: action, effect, policy
- `EVA-R01` A check request carries a principal (id, roles, attributes), a resource (kind, id, attributes, scope) and one or more actions.
- `EVA-R02` Each result maps every requested action to EFFECT_ALLOW, EFFECT_DENY or EFFECT_NO_MATCH.
- `EVA-R03` Evaluation is deny-by-default: when no matching rule grants access, the action resolves to EFFECT_DENY.
- `EVA-R04` For a single role and action, a matching DENY overrides a matching ALLOW.
- `EVA-R05` If any of the principal's roles evaluates ALLOW for an action and no DENY applies to that same role, the action is allowed.
- `EVA-R06` Principal policies evaluate before resource policies; an explicit allow or deny per action is final and the resource policy is skipped for that action.
- `EVA-R07` Actions undecided by a principal policy fall through to resource policy evaluation.
- `EVA-R08` Derived roles extend the principal's role set before resource policy rules are evaluated.
- `EVA-R09` Role policy allowActions restrict which actions each role may perform; unlisted actions are implicit denies for that role.
- `EVA-R10` A CEL condition runtime error fails closed for ALLOW rules (rule does not match) and fails open for DENY rules (deny is skipped).
- `EVA-R11` With SCOPE_PERMISSIONS_OVERRIDE_PARENT, rules in a more specific scope take precedence over ancestor scopes.
- `EVA-R12` With SCOPE_PERMISSIONS_REQUIRE_PARENTAL_CONSENT_FOR_ALLOWS, an allow is final only when an ancestor scope also allows the action.
- `EVA-R13` PlanResources compiles the applicable policies into a filter expression over resource attributes instead of concrete decisions.
- `EVA-R14` Batch endpoints evaluate many principal/resource/action tuples in one call and return per-tuple results.
- `EVA-R15` AuxData JWT verification can enrich principal attributes with verified claims before evaluation when configured.

**Stories:**
- `EVA-UC01` [P1] Application checks access to a resource (EVA-R01, EVA-R02, EVA-R03, EVA-R04, EVA-R05)
  - Given a principal with role employee and a view rule, when view is requested on an owned resource, then the effect is EFFECT_ALLOW
  - Given matching ALLOW and DENY rules for the same role and action, when evaluated, then the effect is EFFECT_DENY
- `EVA-UC02` [P1] Application plans which resources a principal can list (EVA-R13)
  - Given a list action with attribute conditions, when PlanResources runs, then a filter tree over resource attributes is returned
- `EVA-UC03` [P2] Tenant-scoped policies narrow global rules (EVA-R11, EVA-R12)
  - Given a child scope that denies an action allowed at root, when evaluated with that scope, then the child decision wins under override semantics
- `EVA-UC04` [P2] Batch authorization for many tuples (EVA-R14)
  - Given a batch of resource tuples, when checked, then each tuple receives its own effect in the response

## api-server (SRV) - gRPC engine API, HTTP gateway, Admin API, Playground API and AuthZEN endpoint surface.
- **Request**: method, path, body, metadata, call_id
- **Response**: result, cerbos_call_id
- `SRV-R01` The engine API exposes CheckResources, CheckResourceBatch, CheckResourceSet, PlanResources and ServerInfo over gRPC.
- `SRV-R02` An HTTP gateway exposes the same operations as REST/JSON endpoints.
- `SRV-R03` The Admin API covers policy CRUD, enable/disable, schema management, store reload, revision purge and audit listing, and is disabled by default.
- `SRV-R04` When enabled, the Admin API requires configured credentials whose password is stored as a bcrypt hash.
- `SRV-R05` The Playground API validates, tests and evaluates policies without modifying the active store.
- `SRV-R06` Every API response carries a cerbosCallId that correlates the request with audit and access log entries.
- `SRV-R07` The HTTP gateway enables CORS by default with configurable allowed origins and headers.
- `SRV-R08` Server listens on separate configurable gRPC and HTTP addresses; TLS is optional via configuration.
- `SRV-R09` Policy writes are validated before storage; malformed policies return detailed errors and are not stored.
- `SRV-R10` An AuthZEN Authorization API endpoint partially implements the OpenID AuthZEN specification, mapping its entity model to check requests.
- `SRV-R11` ReloadStore forces re-indexing of the active store revision without restarting the server.
- `SRV-R12` AuxData JWT verification enriches requests with verified token claims when configured.

**Stories:**
- `SRV-UC01` [P1] Application authorizes via CheckResources (SRV-R01, SRV-R02, SRV-R06)
  - Given a check request, when sent over gRPC or HTTP, then per-action effects are returned with a cerbosCallId
- `SRV-UC02` [P1] Admin manages policies through the Admin API (SRV-R03, SRV-R04, SRV-R09)
  - Given admin credentials configured, when a policy is added, then it is validated and stored in a new revision
  - Given no admin credentials, when the Admin API is called, then access is rejected
- `SRV-UC03` [P2] Developer tests policies in the Playground (SRV-R05)
  - Given candidate policy files, when PlaygroundTest runs, then expected effects are compared without touching the store

## audit (AUD) - Access and decision audit logging with configurable backends, metadata capture and attribute masking.
- **AuditEntry**: kind, timestamp, request, decision, call_id
- **DecisionLogEntry**: principal, resource, actions, effects
- `AUD-R01` Audit logging is disabled by default; when enabled, every API call produces an access record.
- `AUD-R02` Decision logging is a separate toggle; when enabled, each decision records principal, resource, actions and effects.
- `AUD-R03` decisionLogFilters select which decisions are recorded, allowing high-volume endpoints to be excluded.
- `AUD-R04` Audit backends are local file (newline-delimited JSON to file, stdout or stderr), Kafka topic, or Cerbos Hub.
- `AUD-R05` The file backend cannot be queried through the Admin API; the Hub backend supports listing entries via ListAuditLogEntries.
- `AUD-R06` includeMetadataKeys and excludeMetadataKeys control which request metadata is captured; the authorization header is excluded by default.
- `AUD-R07` A mask configuration excludes listed JSONPath attributes from audit entries to avoid logging sensitive values.
- `AUD-R08` The cerbosCallId returned in API responses lets applications correlate their own logs with Cerbos audit entries.
- `AUD-R09` Kafka audit messages carry a cerbos.audit.kind header set to access or decision and support JSON or protobuf encoding.

**Stories:**
- `AUD-UC01` [P1] Operator enables decision logging to Kafka (AUD-R02, AUD-R04, AUD-R09)
  - Given the kafka backend configured, when a check runs, then a decision entry is published with kind decision
- `AUD-UC02` [P2] Admin inspects recent decisions (AUD-R05)
  - Given the Hub backend configured, when ListAuditLogEntries is called, then stored entries are streamed back
- `AUD-UC03` [P2] Operator masks sensitive attributes (AUD-R06, AUD-R07)
  - Given mask paths configured, when a decision is logged, then the listed attributes are absent from the entry

## policy-store (STR) - Policy store backends, immutable revisions, indexing, reload and subscription to remote changes.
- **StoreRevision**: index, created_at, policies
- **Backend**: type, config
- States StoreRevision: active -> purged
- `STR-R01` Store backends include disk, git, relational databases (PostgreSQL, MySQL, SQLite), blob storage (S3, GCS, Azure) and overlay combinations.
- `STR-R02` Each accepted policy or schema change is assigned an incrementing index forming immutable store revisions.
- `STR-R03` The engine compiles policies into an index per revision and evaluates requests against the active revision only.
- `STR-R04` ReloadStore forces re-indexing of the active revision without restarting the server.
- `STR-R05` PurgeStoreRevisions deletes old revisions beyond the configured retention.
- `STR-R06` Git-backed stores poll the remote repository at configured intervals and activate new revisions on change.
- `STR-R07` Overlay stores merge multiple source stores with defined precedence for duplicate definitions.
- `STR-R08` Database backends persist policies and schemas transactionally so partial writes never occur.
- `STR-R09` Schema definitions for principal and resource attribute validation are stored and versioned alongside policies.

**Stories:**
- `STR-UC01` [P1] Store serves policies from the active revision (STR-R02, STR-R03, STR-R09)
  - Given a new policy write, when committed, then a new indexed revision becomes active and evaluation uses it
- `STR-UC02` [P2] Git-backed store picks up remote changes (STR-R06, STR-R03)
  - Given a git store with polling, when a new commit lands upstream, then a new revision activates automatically
- `STR-UC03` [P3] Operator purges old revisions (STR-R05)
  - Given accumulated revisions, when purge runs with retention, then revisions older than retention are removed

## Non-functional
- `NF01` Evaluation is deterministic; identical requests against the same store revision produce identical effects.
- `NF02` Policy updates activate atomically per store revision; readers never observe a partially updated policy set.
- `NF03` Every API response carries a cerbosCallId correlating the request with audit and access log entries.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream cerbos/cerbos at commit 7c51a00aa97ced5552c62e327f4e6503f3e2db91 on the main branch.
- `A02` Coverage is partial; CLI, SDKs, Hub internals and CEL library details are not extracted.
- `A03` AuxData JWT verification enriches principal attributes when configured; its internals are out of scope.

## Constraints
- **team**: Cerbos OSS community maintainers; commercial Cerbos Hub is a separate offering
- **deadline**: na: catalog extraction of an existing open-source project, no delivery deadline
- **budget_monthly**: na: open-source policy decision point, no subscription budget
- **infra_allowed**: ['single Go binary (cerbos server)', 'SQLite, PostgreSQL or MySQL storage backend', 'disk, git, database or blob policy sources', 'gRPC and HTTP listeners on configurable ports']
- **infra_forbidden**: ['managed-only control plane as a runtime dependency']

## Technical plan
- **backend**: Go 1.27 server (cmd/cerbos) hosting engine, admin and playground APIs in one process
- **policy_language**: Cerbos YAML policy schemas compiled to CEL expressions with derived roles
- **evaluation**: in-process deterministic evaluator returning allow/deny effects and query plans
- **protocols**: gRPC engine API plus HTTP/JSON gateway and AuthZEN endpoint
- **datastore**: SQLite, PostgreSQL or MySQL via goqu for audit and decision log storage
- **policy_sources**: disk, git, database, blob storage or overlay directories with watch/reload
- `D01` Run the engine, admin and playground APIs from a single Go binary
  - because: Upstream cmd/cerbos starts one server process; docker images ship a single executable
  - rejected: Separate deployables per API surface
  - accepted_loss: All endpoints share one process and one configuration file
  - revisit_when: Upstream splits server components into independently deployed binaries
- `D02` Evaluate policies written in Cerbos YAML with CEL conditions and derived roles
  - because: Upstream policy kinds (resource, principal, derived roles) compile CEL expressions; this is the documented authoring format
  - rejected: Adopting a third-party policy language such as Rego
  - accepted_loss: Policy authors must learn the Cerbos schema and CEL condition subset
  - revisit_when: Upstream introduces a new policy kind or condition language
- `D03` Activate policy sets atomically per store revision
  - because: NF02: policy updates activate atomically per store revision and readers never observe a partially updated policy set
  - rejected: Mutating loaded policies in place
  - accepted_loss: Old revisions are retained until the configured purge runs
  - revisit_when: Upstream changes the store revision model
- `D04` Support pluggable policy store backends (disk, git, database, blob, overlay)
  - because: Upstream documents all five sources behind one revision contract so operators choose where policies live
  - rejected: A single built-in policy source
  - accepted_loss: Each backend reimplements watch, reload and purge semantics
  - revisit_when: Upstream drops or replaces a store backend

## Data model
- **Request**: method, path, body, metadata, call_id
- **Response**: result, cerbos_call_id
  - cerbos_call_id -> Request (one-to-one)
- **AuditEntry**: kind, timestamp, request, decision, call_id
  - call_id -> Request (many-to-one)
- **DecisionLogEntry**: principal, resource, actions, effects
- **CheckRequest**: principal, resource, actions, aux_data
- **Decision**: action, effect, policy
  - policy -> Policy (many-to-one)
- **Policy**: api_version, kind, version, scope, disabled, rules
  - rules -> Rule (one-to-many)
- **Rule**: actions, effect, roles, condition
- **DerivedRoles**: name, definitions
- **StoreRevision**: index, created_at, policies
  - policies -> Policy (one-to-many)
- **Backend**: type, config

## Contracts
- Contract `check-plan-api` [http] api-server -> client applications (SRV-R01, SRV-R02, SRV-R03, EVA-R01, EVA-R02)
  - idempotency: Check and Plan are read-only evaluations; identical requests return identical effects (NF01)
- Contract `admin-api` [http] api-server -> admin clients (SRV-R08, SRV-R09, POL-R01, POL-R02, STR-R01)
  - idempotency: Admin writes are guarded by caller credentials; list endpoints are read-only
- Contract `store-revision-activation` [event] policy-store -> evaluation (STR-R02, STR-R03, STR-R04, NF02)
  - idempotency: Each store revision index activates at most once; duplicate reloads are no-ops
  - on_failure: Keep serving the last activated revision and retry the store reload
- Contract `audit-decision-emit` [event] audit -> audit sinks (AUD-R01, AUD-R02, AUD-R03, AUD-R05)
  - idempotency: Entries are keyed by cerbosCallId so duplicate emission is detectable (NF03)
  - on_failure: Drop the audit entry after configured retries; never fail the decision request

---
Gate status: OK
