# Spec (generated; do not edit)

**Zanzibar-style authorization database that stores schema definitions and relationship tuples and answers permission checks, lookups and expansions via gRPC.**  (size L)

**Users:** client_app: Application service that calls check, lookup, expand and watch APIs to enforce authorization; schema_admin: Operator who writes and updates namespace schema definitions; relationship_writer: Service that writes and deletes relationship tuples, optionally with caveats and preconditions; operator: Deployer who configures the datastore, auth, dispatch and consistency behavior

**Scope:** Schema language: object definitions, relations, permission expressions, subjects and caveats; Relationship tuples: subject forms, caveat context, expiration and write preconditions; Permission evaluation: check, bulk check, lookup resources, lookup subjects, expand and watch; Caveat evaluation with per-request context at check time; Consistency model: zedtokens and minimize-latency, at-least-as-fresh, at-exact-snapshot, fully-consistent; gRPC API surface, preshared-key auth, TLS and datastore backends

**Out of scope:** Client SDKs and language bindings beyond the protobuf contract; The developer/playground API and schema language server details; Caveat CEL standard library internals; Database-specific datastore tuning and replication topology details

## schema (SCH) - Namespace schema definitions, relations, permission expressions, subject forms and caveats.
- **NamespaceDefinition**: name, relations, permissions
- **Relation**: name, type, caveat
- **Permission**: name, expression
- `SCH-R01` A schema defines namespaces; each namespace declares typed relations and computed permissions.
- `SCH-R02` Relations declare allowed subject types; subjects may be direct users, usersets (group#member) or wildcards.
- `SCH-R03` Permissions are expressions over relations supporting union, intersection, exclusion and arrow (computed userset) operators.
- `SCH-R04` Wildcard subjects such as user:* grant membership to every subject of that type on the relation.
- `SCH-R05` Schema text must compile; invalid definitions are rejected with errors and never partially applied.
- `SCH-R06` A schema write replaces the full schema atomically; there is no partial namespace update.
- `SCH-R07` Permissions and relations may reference caveats, CEL expressions evaluated with request context at check time.
- `SCH-R08` Relation types may be subject-only, userset-only or both, restricting which subject forms are valid.
- `SCH-R09` Schema reads return the current compiled schema text and its hash used in consistency tokens.
- `SCH-R10` Namespaces may declare caveat definitions consumed by relations and permission expressions.

**Stories:**
- `SCH-UC01` [P1] Admin deploys a namespace schema (SCH-R01, SCH-R03, SCH-R05, SCH-R06)
  - Given valid schema text, when WriteSchema runs, then the schema compiles and becomes active atomically
  - Given schema with a syntax error, when written, then it is rejected and the previous schema stays active
- `SCH-UC02` [P2] Admin models group membership and document access (SCH-R02, SCH-R03, SCH-R04)
  - Given document relation viewer accepting user and group#member, when tuples exist, then permission view = viewer resolves through arrows

## relationships (REL) - Relationship tuples (resource, relation, subject) with caveats, expiration, preconditions and bulk transfer.
- **Relationship**: resource, relation, subject, caveat, expiration
- **RelationshipUpdate**: operation, relationship, optional_caveat
- **Precondition**: operation, filter
- `REL-R01` A relationship tuple binds a resource object and relation to a subject, which may be a direct object or a userset with a subject relation.
- `REL-R02` Writes use operations CREATE, TOUCH or DELETE; CREATE fails if the tuple already exists and TOUCH upserts.
- `REL-R03` Each write may carry a caveat name and context stored with the tuple and evaluated at check time.
- `REL-R04` Relationships may carry an optional expiration; expired tuples stop granting access once the expiration passes.
- `REL-R05` Write calls accept preconditions asserting expected relationship state before applying updates; a failed precondition rejects the whole call.
- `REL-R06` Precondition count is bounded; exceeding the maximum returns an error.
- `REL-R07` ReadRelationships streams matching tuples filtered by resource, relation, subject or optional cursor.
- `REL-R08` Bulk export streams all relationships (optionally filtered) with a revision cursor for incremental sync.
- `REL-R09` Bulk import writes relationships in batches at a chosen consistency level.
- `REL-R10` Every successful write returns a zedtoken identifying the revision at which the change is visible.
- `REL-R11` Duplicate relationship updates within one call are rejected.

**Stories:**
- `REL-UC01` [P1] Writer grants a user access to a document (REL-R01, REL-R02, REL-R10)
  - Given document:1 and user:tom, when a viewer tuple is written, then the zedtoken reflects the new revision
  - Given the tuple already exists, when CREATE is used, then the call fails
- `REL-UC02` [P1] Writer applies conditional access with caveats (REL-R03, REL-R04)
  - Given a tuple with caveat ip_in_range and context, when written, then context is stored and evaluated at check time
  - Given a tuple past its expiration, when checked, then it no longer grants access
- `REL-UC03` [P2] Writer guards a multi-step change with preconditions (REL-R05, REL-R06)
  - Given a precondition expecting an existing owner tuple, when it holds, then updates apply; when it fails, the call is rejected

## permissions (PER) - Permission evaluation APIs: check, bulk check, lookup resources, lookup subjects, expand and watch.
- **CheckRequest**: resource, permission, subject, context
- **CheckResult**: permissionship, zed_token
- **LookupResult**: resource_id, subject
- `PER-R01` CheckPermission answers whether a subject has a permission on a resource at a chosen consistency.
- `PER-R02` CheckBulkPermissions evaluates many check items in one call and returns per-item results.
- `PER-R03` Results express PERMISSIONSHIP_HAS_PERMISSION or PERMISSIONSHIP_NO_PERMISSION plus the zedtoken of the evaluated revision.
- `PER-R04` LookupResources streams the IDs of resources where the subject has the permission, optionally filtered by optional_subject_relation.
- `PER-R05` LookupSubjects streams the subjects that have the permission on a resource, including userset expansion.
- `PER-R06` ExpandPermissionTree returns the tree of relations and permissions that produced a result for debugging.
- `PER-R07` Caveat expressions attached to relations or permissions are evaluated with the request context; missing or failing context denies the caveat path.
- `PER-R08` Permission expressions are computed by walking the schema: unions allow if any branch allows, intersections require all, exclusions deny when the excluded branch allows.
- `PER-R09` Arrow expressions delegate to a relation on the subject side, enabling userset and group-style indirection.
- `PER-R10` Watch streams relationship changes ordered by revision so consumers can react to authorization changes.
- `PER-R11` Check results are memoized per dispatch within a request but never across consistency revisions.

**Stories:**
- `PER-UC01` [P1] App checks a single permission (PER-R01, PER-R03, PER-R07, PER-R08)
  - Given document:1 viewer tuples for user:tom, when view is checked, then HAS_PERMISSION with a zedtoken is returned
  - Given a caveat requiring ip_in_range and matching context, when checked, then the caveat passes and access is granted
- `PER-UC02` [P1] App lists resources a user can view (PER-R04, PER-R09)
  - Given several document tuples, when LookupResources streams, then only permitted resource ids are emitted
- `PER-UC03` [P2] App discovers who can perform an action (PER-R05, PER-R06)
  - Given a resource, when LookupSubjects runs, then matching subjects stream back, expandable via ExpandPermissionTree

## consistency (CON) - Zedtoken-based consistency model controlling which datastore revision each request reads.
- **ZedToken**: revision, schema_hash, datastore_instance
- **Consistency**: requirement
- `CON-R01` Every mutation response returns a zedtoken encoding the datastore revision and schema hash at which the change is visible.
- `CON-R02` A request may specify no consistency requirement, in which case the server default applies.
- `CON-R03` minimize_latency reads the fastest available revision and may return stale results.
- `CON-R04` at_least_as_fresh with a zedtoken guarantees reads see at least that token's revision.
- `CON-R05` at_exact_snapshot with a zedtoken pins reads to exactly that revision.
- `CON-R06` fully_consistent waits until all pending writes are applied before answering, at higher latency cost.
- `CON-R07` Zedtokens also carry the datastore instance identity; tokens from another instance are handled per configured mismatched-token policy.
- `CON-R08` Responses return the zedtoken of the revision actually read, enabling read-your-writes chaining.
- `CON-R09` Invalid or malformed zedtokens are rejected with InvalidArgument.

**Stories:**
- `CON-UC01` [P1] App chains write-then-read for read-your-writes (CON-R01, CON-R04, CON-R08)
  - Given a write returning zedtoken Z, when a check uses at_least_as_fresh Z, then the check sees the write
- `CON-UC02` [P1] App performs a point-in-time audit check (CON-R05)
  - Given a stored zedtoken, when a check uses at_exact_snapshot, then evaluation runs at exactly that revision
- `CON-UC03` [P2] App trades freshness for latency (CON-R03, CON-R06)
  - Given latency-sensitive traffic, when minimize_latency is used, then reads hit the fastest replica revision

## api-server (SRV) - gRPC service surface, authentication, TLS, dispatch workers and operational endpoints.
- **Request**: method, message, metadata, consistency
- **Response**: message, zed_token
- `SRV-R01` The API is gRPC-based with services for schema, permissions, watch and experimental bulk operations.
- `SRV-R02` Authentication uses a preshared key presented per call; requests without valid credentials are rejected.
- `SRV-R03` TLS is optional and configurable for encrypting client connections.
- `SRV-R04` Consistency requirements and optional cursors are request fields interpreted by the consistency middleware.
- `SRV-R05` Every successful mutation returns a zedtoken for the written revision.
- `SRV-R06` Dispatch workers resolve permission graphs asynchronously; check latency depends on dispatch cache warmth.
- `SRV-R07` Health and metrics endpoints expose liveness, readiness and Prometheus metrics.
- `SRV-R08` Relationship and schema writes are validated against the active schema before being stored.
- `SRV-R09` Requests carry deadline and metadata propagated through dispatch for tracing and cancellation.
- `SRV-R10` Experimental APIs cover bulk check, bulk export and import and are versioned separately.

**Stories:**
- `SRV-UC01` [P1] Client performs authenticated check calls (SRV-R01, SRV-R02, SRV-R04)
  - Given a valid preshared key, when CheckPermission is called, then the result and zedtoken are returned
  - Given an invalid key, when any RPC is called, then it is rejected as unauthenticated
- `SRV-UC02` [P1] Client streams relationship changes via Watch (SRV-R01, SRV-R09)
  - Given an established watch stream, when a relationship is written, then a change event ordered by revision is emitted
- `SRV-UC03` [P2] Operator monitors the service (SRV-R07)
  - Given the server running, when health or metrics endpoints are scraped, then status and counters are returned

## datastore (STR) - Pluggable datastore backends storing namespaces, relationships, caveats and dispatch state at monotonic revisions.
- **Datastore**: type, config
- **Revision**: id, timestamp
- **Namespace**: name, config
- States Revision: committed -> garbage_collected
- `STR-R01` Datastore backends include PostgreSQL, MySQL, Spanner, CockroachDB and an in-memory implementation for development.
- `STR-R02` All writes commit at monotonically increasing revisions; reads select a revision per the request consistency.
- `STR-R03` Namespaces, relationships, caveats and schema definitions share one datastore under separate tables.
- `STR-R04` Relationship tuples carry optional caveat context and expiration metadata persisted with the tuple.
- `STR-R05` Dispatch state caches computed relation edges to accelerate permission graph walks.
- `STR-R06` Garbage collection removes revisions and expired relationships older than configured horizons.
- `STR-R07` Read operations stream results cursor-based so large scans do not load everything into memory.
- `STR-R08` Datastore-specific features such as expiration and watch are gated by datastore capabilities.

**Stories:**
- `STR-UC01` [P1] Datastore serves revision-pinned reads (STR-R02, STR-R07)
  - Given committed revisions, when a read at revision R runs, then only tuples at or before R are visible
- `STR-UC02` [P1] Expired relationships stop granting access (STR-R04, STR-R08)
  - Given a tuple with expiration, when the expiration passes, then checks no longer see it
- `STR-UC03` [P2] Operator migrates or tunes the datastore (STR-R01, STR-R06)
  - Given a configured datastore, when migrations run, then schema objects are created and GC horizons applied

## Non-functional
- `NF01` Check results are computed from a single consistent datastore snapshot selected by the request consistency token.
- `NF02` Every mutation response returns a zedtoken encoding the revision at which the write became visible.
- `NF03` Lookup and expand operations stream results so large result sets are not materialized in memory.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream authzed/spicedb at commit 2993eb07da419d062594c751be3cbd4753024584 on the main branch.
- `A02` Coverage is partial; client SDKs, developer API, LSP and datastore tuning are not extracted.
- `A03` Relationship expiration is supported only on datastores that allow it; the default depends on configuration.

## Constraints
- **team**: na: upstream is maintained by AuthZed with community contributors; no fixed delivery team
- **deadline**: na: continuously released open-source project with no fixed delivery deadline
- **budget_monthly**: na: self-hosted Go service; cost is the operator's datastore and host
- **infra_allowed**: ['Go runtime host for the gRPC server', 'external datastore: PostgreSQL, MySQL, Spanner or CockroachDB', 'in-memory datastore for development', 'gRPC clients over TLS or preshared key']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service-mesh', 'embedded file datastore']

## Technical plan
- **backend**: Go gRPC server (authzed/spicedb) exposing schema, permission, watch and bulk services
- **api**: protobuf-defined gRPC API; preshared-key auth per call, optional TLS, health/metrics endpoints
- **datastore**: pluggable datastore driver: PostgreSQL, MySQL, Spanner, CockroachDB or in-memory dev store
- **dispatch**: in-process dispatch cache that walks schema-defined permission graphs asynchronously
- `D01` Zanzibar-style model: store namespace schema plus relationship tuples and compute permissions at read time
  - because: Reified per-user permissions would need rewrites on every tuple change; tuple storage scales to billions of relationships (SCH-R01, REL-R01)
  - rejected: Precomputed ACL lists per resource or user
  - accepted_loss: Check latency depends on dispatch cache warmth (SRV-R06); graph walks cost CPU
  - revisit_when: P99 check latency cannot meet the caller's SLO even with warm dispatch
- `D02` Zedtoken-based consistency: every mutation returns a revision token and reads may pin minimize_latency, at_least_as_fresh, at_exact_snapshot or fully_consistent
  - because: CON-R01..R08: callers choose freshness vs latency; read-your-writes chaining comes free via returned tokens
  - rejected: Single global strong-consistency mode only
  - accepted_loss: Token lifecycle and mismatched-instance handling add client complexity (CON-R07, CON-R09)
  - revisit_when: Clients consistently misuse tokens and stale reads cause incidents
- `D03` Caveats as CEL expressions stored on tuples and evaluated with per-request context at check time
  - because: PER-R07/REL-R03: conditional access (IP ranges, timestamps) without rewriting tuples when context changes
  - rejected: External policy engine call per check
  - accepted_loss: CEL evaluation cost on every check touching a caveated tuple; context must be supplied by callers
  - revisit_when: Caveat evaluation dominates check latency or CEL expressiveness is insufficient
- `D04` Pluggable datastore backends with capability gating for expiration and watch
  - because: STR-R01/STR-R08: operators pick PostgreSQL, MySQL, Spanner, CockroachDB or in-memory; features degrade per backend capability
  - rejected: Single embedded datastore
  - accepted_loss: Feature matrix per datastore; dev/prod behavior drift (expiration, watch)
  - revisit_when: A required datastore cannot support a core feature

## Data model
- **NamespaceDefinition**: name, relations, permissions
  - name -> Relation (one-to-many)
  - name -> Permission (one-to-many)
  - name -> Namespace (one-to-one)
- **Relation**: name, type, caveat
  - namespace -> NamespaceDefinition (many-to-one)
- **Permission**: name, expression
  - namespace -> NamespaceDefinition (many-to-one)
- **Relationship**: resource, relation, subject, caveat, expiration
  - resource -> NamespaceDefinition (many-to-one)
  - relationship -> RelationshipUpdate (one-to-many)
- **RelationshipUpdate**: operation, relationship, optional_caveat
  - relationship -> Relationship (many-to-one)
  - precondition -> Precondition (many-to-one)
- **Precondition**: operation, filter
- **CheckRequest**: resource, permission, subject, context
  - consistency -> Consistency (many-to-one)
- **CheckResult**: permissionship, zed_token
  - zed_token -> ZedToken (many-to-one)
- **LookupResult**: resource_id, subject
- **ZedToken**: revision, schema_hash, datastore_instance
  - datastore_instance -> Datastore (many-to-one)
  - revision -> Revision (many-to-one)
- **Consistency**: requirement
- **Datastore**: type, config
  - datastore -> Namespace (one-to-many)
  - datastore_instance -> Revision (one-to-many)
- **Revision**: id, timestamp
  - datastore -> Datastore (many-to-one)
- **Namespace**: name, config
  - name -> NamespaceDefinition (one-to-one)
  - datastore -> Datastore (many-to-one)
- **Request**: method, message, metadata, consistency
  - consistency -> Consistency (many-to-one)
- **Response**: message, zed_token
  - zed_token -> ZedToken (many-to-one)

## Contracts
- Contract `grpc_api` [http] api-server -> permissions -> relationships -> schema -> consistency -> client application (SRV-R01, SRV-R02, SRV-R04, SRV-R08, SRV-R09)
  - idempotency: Unary gRPC calls carry preshared-key auth and optional consistency fields; writes validate against active schema before storing (SRV-R02, SRV-R08)
- Contract `permission_checks` [http] permissions -> client application -> datastore (PER-R01, PER-R02, PER-R03, PER-R04, PER-R05, PER-R06, PER-R08, PER-R09)
  - idempotency: Check/lookup/expand evaluate at the request's chosen consistency revision; results never memoized across revisions (PER-R01..R03, PER-R11, CON-R03)
- Contract `schema_writes` [http] schema -> datastore -> schema administrator (SCH-R01, SCH-R02, SCH-R03, SCH-R05, SCH-R06, SCH-R09)
  - idempotency: Schema write replaces the full definition atomically and must compile; reads return text plus hash used in zedtokens (SCH-R05, SCH-R06, SCH-R09)
  - on_failure: Invalid schema is rejected with errors and never partially applied (SCH-R05)
- Contract `relationship_writes` [http] relationships -> datastore -> consistency -> relationship writer (REL-R02, REL-R03, REL-R04, REL-R05, REL-R10, REL-R11)
  - idempotency: CREATE/TOUCH/DELETE semantics with optional caveat, expiration and preconditions; duplicate updates in one call rejected (REL-R02, REL-R05, REL-R11)
  - on_failure: Failed precondition rejects the whole call; expired tuples simply stop granting access (REL-R04, REL-R05)
- Contract `watch_stream` [event] relationships -> client application -> permissions (PER-R10, STR-R07, STR-R08)
  - idempotency: Watch streams changes ordered by revision so consumers resume from a cursor (PER-R10, STR-R07)
  - on_failure: Stream resumes from the last seen revision cursor; datastore without watch capability rejects the call (STR-R08)
- Contract `bulk_sync` [job] relationships -> datastore -> relationship writer (REL-R08, REL-R09, REL-R10)
  - idempotency: Bulk export streams tuples with a revision cursor for incremental sync; bulk import writes in batches at chosen consistency (REL-R08, REL-R09)
  - on_failure: Failed batches are retried by the caller using the last committed revision cursor
- Contract `dispatch_resolution` [job] permissions -> datastore (SRV-R06, STR-R05, PER-R11)
  - idempotency: Dispatch workers resolve permission graphs asynchronously and cache edges; check latency depends on cache warmth (SRV-R06, STR-R05)
  - on_failure: Cache miss recomputes the graph from the datastore at the request revision; no stale results across revisions (PER-R11)

---
Gate status: OK
