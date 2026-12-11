# Spec (generated; do not edit)

**Feature flag service where operators define flags with ranked segments of constraint rules and percentage distributions, and applications evaluate deterministic variants for entities at runtime.**  (size M)

**Users:** operator: Person who manages flags, variants, tags, segments, constraints and distributions through the admin API and UI; api_client: Application or SDK caller that evaluates flags, posts exposures and ingests recorded eval data; integrator: Operator who consumes the JSON export or snapshot IDs to serve flags through eval-only or CDN-style deployments

**Scope:** flag lifecycle, keys, templates, entity types, tags and duplication; segments with rank ordering, rollout percent, constraints and variant distributions; deterministic evaluation engine with batching, tag-based lookup and debug logs; exposure reporting and gated async data recording to stream sinks; flag snapshots, eval cache freshness, eval-only mode and auth modes

**Out of scope:** user registration, login provider internals and role-based authorization (auth is optional transport-level JWT or basic auth only); Vue UI screens, admin dashboard behavior and debug console rendering; data recorder sink implementations beyond their shared gating and record frame shape; client SDK internals for flagr clients and server SDKs; Datar warehouse schema and A/B analysis SQL; multi-tenant organizations, teams and per-tenant isolation (single deployment scope)

## flags (FLG) - Flag lifecycle, safe keys, templates, entity types, tags, variants and flag duplication.
- **Flag**: id, key, description, created_by, updated_by, enabled, data_records_enabled, entity_type, snapshot_id, notes, deleted_at
- **Variant**: id, flag_id, key, attachment
- **Tag**: id, value, deleted_at
- **FlagEntityType**: id, key
- States Flag: created -> enabled | disabled -> soft_deleted -> restored
- States Variant: created -> renamed -> deleted
- States Tag: created -> associated -> deleted
- `FLG-R01` An omitted flag key is replaced by a generated secure random key; a supplied key must match the safe-key format and be at most 63 characters.
- `FLG-R02` Flag keys are unique; creating or duplicating into an existing key is rejected with 400.
- `FLG-R03` Safe keys allow word characters, digits, dash, slash, dot and colon; safe tag values additionally allow spaces, all capped at 63 characters.
- `FLG-R04` A tag value that fails safe-value validation is rejected with 400; tag values are globally unique and creating a tag on a flag finds-or-creates then associates it.
- `FLG-R05` The template parameter accepts only empty or simple_boolean_flag; any other value is rejected with 400.
- `FLG-R06` simple_boolean_flag creates one variant keyed on and one segment at rank 999 with 100 percent rollout and a single 100 percent distribution to on.
- `FLG-R07` Setting entityType registers the key in flag_entity_type (created if absent) and, when non-empty, overrides the entityType recorded on every evaluation result.
- `FLG-R08` A disabled flag short-circuits evaluation to a blank variantKey without evaluating any segment.
- `FLG-R09` Duplicating a flag copies its enabled state, dataRecordsEnabled, entityType, variants with attachments, tags and all segments with constraints and distributions under a new key.
- `FLG-R10` Deleting a variant is rejected while any segment distribution references it with a non-zero percent; zero-percent references are cleaned up in the same request.
- `FLG-R11` Variant keys must satisfy the safe-key rule and renaming a variant key synchronizes distribution.variant_key rows inside the same transaction.
- `FLG-R12` Variant attachment is a free-form JSON object stored per variant and returned on the evaluation result when that variant is chosen.
- `FLG-R13` Flags, segments and their children are soft-deleted via deleted_at; restore is a first-class flag operation distinct from create.

**Stories:**
- `FLG-UC01` [P1] Operator creates a boolean flag from the built-in template (FLG-R01, FLG-R05, FLG-R06)
  - Given no key supplied, when the operator creates a flag with template simple_boolean_flag, then a random key is generated and the flag has variant on at 100 percent rollout
  - Given template value custom_template, when the operator creates a flag, then the request is rejected with 400
- `FLG-UC02` [P1] Operator toggles a flag on and off (FLG-R08)
  - Given an enabled flag, when the operator sets enabled false, then evaluations return a blank variantKey
  - Given a disabled flag, when the operator re-enables it, then evaluations resume segment matching
- `FLG-UC03` [P2] Operator clones an existing flag configuration (FLG-R02, FLG-R09)
  - Given a configured flag, when the operator duplicates it with a fresh key, then the copy preserves segments, constraints, distributions, variants, tags and rollout settings
  - Given the target key already exists, when the operator duplicates, then the request is rejected with 400
- `FLG-UC04` [P2] Operator deletes a variant still referenced by a distribution (FLG-R10)
  - Given a variant with a 30 percent distribution, when the operator deletes it, then the request is rejected with 400
  - Given a variant whose only distribution rows have zero percent, when the operator deletes it, then the variant and its empty distribution rows are removed

## segments (SEG) - Segments with rank ordering, rollout percent, property constraints and variant distributions.
- **Segment**: id, flag_id, description, rank, rollout_percent, deleted_at
- **Constraint**: id, segment_id, property, operator, value
- **Distribution**: id, segment_id, variant_id, variant_key, percent, bitmap
- States Segment: created -> reordered -> updated -> deleted
- States Constraint: created -> updated -> deleted
- States Distribution: created -> updated -> deleted
- `SEG-R01` A new segment defaults to rank 999; reordering assigns rank equal to the position in the submitted segment ID list starting at 0.
- `SEG-R02` Segments are stored and evaluated in ascending rank then ascending id order.
- `SEG-R03` A segment with zero constraints matches every entity regardless of entityContext content.
- `SEG-R04` A constraint requires non-empty property, operator and value; each must also pass safe-value validation.
- `SEG-R05` The constraint operator must be one of EQ, NEQ, LT, LTE, GT, GTE, EREG, NEREG, IN, NOTIN, CONTAINS or NOTCONTAINS.
- `SEG-R06` A constraint whose value cannot be parsed into a condition expression for its operator is rejected with 400 at write time.
- `SEG-R07` Replacing a segment's distributions requires every percent present and their sum to equal exactly 100, otherwise 400.
- `SEG-R08` Every distribution must reference a variant that belongs to the same flag and its variantKey must equal that variant's current key.
- `SEG-R09` Distribution storage keeps a percent plus a 1000-bucket bitmap; the reported percent is derived from the bitmap.
- `SEG-R10` rollout_percent gates whether a matched segment assigns a variant at all; a miss yields an empty variantKey without trying later segments.
- `SEG-R11` Segment, constraint and distribution writes are validated to belong to the flag in the request path before mutation.
- `SEG-R12` Deleting a segment is a soft delete that validates flag ownership first; orphan handling of its constraints and distributions depends on database foreign-key behavior.

**Stories:**
- `SEG-UC01` [P1] Operator builds an audience segment with constraints and a split (SEG-R03, SEG-R04, SEG-R05, SEG-R07, SEG-R08)
  - Given a segment with constraint country EQ US, when the operator saves it with two distributions summing to 100 percent, then the segment is stored under the flag
  - Given distributions summing to 90, when the operator saves them, then the request is rejected with 400
  - Given a distribution pointing at another flag's variant, when the operator saves it, then the request is rejected with 400
- `SEG-UC02` [P1] Operator orders segments so narrow audiences win (SEG-R01, SEG-R02)
  - Given three segments, when the operator submits their ids in a new order, then ranks are rewritten to 0, 1, 2 in that order
  - Given the default rank 999 on a new segment, when segments are listed, then it sorts after explicitly ranked ones
- `SEG-UC03` [P2] Operator configures a partial rollout holdout (SEG-R10)
  - Given a matched segment with rollout_percent 25, when an entity is evaluated, then roughly a quarter of entities receive a variant and the rest get an empty variantKey
- `SEG-UC04` [P2] Operator cleans up a segment (SEG-R12)
  - Given a segment with constraints and distributions, when the operator deletes it through the owning flag, then the segment is soft-deleted and the flag snapshot updates

## evaluation (EVL) - Deterministic flag evaluation engine: flag resolution, ordered segment matching, constraint evaluation, CRC32 bucketing and batch evaluation.
- **EvalContext**: entity_id, entity_type, entity_context, enable_debug, flag_id, flag_key, flag_tags, flag_tags_operator
- **EvalResult**: flag_id, flag_key, flag_snapshot_id, segment_id, variant_id, variant_key, variant_attachment, flag_tags, timestamp, record_source, data_records_enabled, eval_debug_log
- States EvalResult: evaluated -> variant_assigned | blank_assigned -> recorded
- `EVL-R01` Evaluation resolves the flag by numeric flagID first and falls back to flagKey against the eval cache; a missing or deleted flag returns a blank result with a not-found debug message and no recorded row.
- `EVL-R02` A disabled flag or a flag with zero segments returns HTTP 200 with an empty variantKey without evaluating segments.
- `EVL-R03` Segments are tried in rank order; the first segment whose constraints match, or that has no constraints, claims the entity and stops evaluation.
- `EVL-R04` When a segment has constraints but entityContext is absent or not a map, when constraint evaluation errors, or when constraints do not match, evaluation proceeds to the next segment.
- `EVL-R05` A matched segment whose rollout or distribution yields no variant returns an empty variantKey and evaluation stops; later segments are never tried.
- `EVL-R06` An empty entityID is replaced by a randomly generated randomly_generated_* identifier before bucketing, making that evaluation non-sticky.
- `EVL-R07` Variant selection buckets entityID with CRC32 over 1000 buckets salted by the flag ID, so the same entity always lands on the same variant for a given flag.
- `EVL-R08` Within a matched segment, rollout_percent first decides whether the entity enters the rollout; survivors are then assigned by walking the accumulated distribution percents.
- `EVL-R09` flagTags with operator ANY (the default) evaluates every flag carrying at least one listed tag; operator ALL requires flags carrying every listed tag.
- `EVL-R10` Batch evaluation accepts flagIDs, flagKeys and flagTags, deduplicates repeated flag IDs and keys, and rejects the request when entities times flags exceeds the configured batch size limit.
- `EVL-R11` Per-segment debug logs are returned only when the server enables eval debug and the request sets enableDebug; otherwise debug output is skipped on the hot path.
- `EVL-R12` Every non-early-return evaluation emits metrics labeled by entity type, flag and variant, and is offered to the data recorder when the flag opts in and recorder gates pass.
- `EVL-R13` The evaluation result always echoes flagSnapshotID, variantKey, variantAttachment, segmentID and a server timestamp, even for blank assignments.
- `EVL-R14` GET evaluation endpoints accept the same payloads as POST via a JSON query parameter and reject overlong queries.

**Stories:**
- `EVL-UC01` [P1] Application evaluates a flag for an entity (EVL-R01, EVL-R02, EVL-R03, EVL-R07, EVL-R13)
  - Given an enabled flag with one unconstrained segment distributing 100 percent to variant on, when the app evaluates with a stable entityID, then variantKey on is returned with the current flagSnapshotID
  - Given the same entityID evaluated twice, when the flag is unchanged, then the same variantKey is returned both times
  - Given a flagID that does not exist, when the app evaluates, then the result is blank with a not-found debug message
- `EVL-UC02` [P1] Operator relies on segment priority for overlapping audiences (EVL-R03, EVL-R04, EVL-R05)
  - Given a rank-0 segment matching country US and a rank-999 catch-all, when an entity with country US is evaluated, then only the rank-0 segment runs
  - Given the rank-0 segment matched but rolled the entity out of the variant, when evaluation completes, then variantKey is empty and the catch-all is not tried
- `EVL-UC03` [P1] Client sends a batch of entities across several flags (EVL-R09, EVL-R10)
  - Given 3 entities and flagKeys [a, a, b], when the batch is evaluated, then each entity produces results for flags a and b exactly once
  - Given flagTags [beta] with operator ALL, when flags carry only some of the tags, then only flags carrying all tags are evaluated
- `EVL-UC04` [P2] Debugger inspects why a segment did or did not match (EVL-R04, EVL-R11)
  - Given eval debug enabled server-side, when a request sets enableDebug and a constraint misses, then the response includes a segment debug log explaining the miss
  - Given eval debug disabled server-side, when the same request is sent, then no segment debug logs are produced

## exposure (EXP) - Client-reported impression logging with per-row validation, batch limits and triple-gated async recording.
- **Exposure**: flag_id, flag_key, variant_id, variant_key, entity_id, entity_type, entity_context, flag_snapshot_id, timestamp
- **ExposureRowError**: index, message
- **DataRecord**: flag_id, flag_key, flag_snapshot_id, variant_id, variant_key, entity_id, entity_type, entity_context, timestamp, record_source
- States Exposure: received -> validated -> accepted | row_rejected
- States DataRecord: gated -> queued -> recorded | dropped
- `EXP-R01` POST exposures requires a non-empty exposures array; an empty or missing body is rejected with 400.
- `EXP-R02` A batch larger than the configured exposure batch size (default 100) is rejected with 400.
- `EXP-R03` Each exposure row requires entityID; invalid rows are reported per-row in the errors array with their index while valid rows still process and the response stays 200.
- `EXP-R04` An exposure resolves its flag by flagID or flagKey and its variant by variantID or variantKey; rows that cannot resolve are rejected per-row.
- `EXP-R05` Exposure does not re-run segment constraints; entityContext is recorded verbatim as impression attributes.
- `EXP-R06` An accepted exposure increments loggedCount only when the resolved flag has dataRecordsEnabled and the global recorder gates pass; otherwise it is accepted but not counted as logged.
- `EXP-R07` Recorded rows are tagged recordSource exposure for impressions and evaluation for server evaluations, sharing the same record frame and sinks.
- `EXP-R08` A record is only emitted when the global recorder is enabled, the configured recorder type is active and the flag has dataRecordsEnabled true; all three gates are required.
- `EXP-R09` When recording gates are closed, valid exposure requests still return 200 with loggedCount 0, meaning accepted rather than written.

**Stories:**
- `EXP-UC01` [P1] Client reports that a user saw an experiment surface (EXP-R03, EXP-R04, EXP-R05, EXP-R07)
  - Given an evaluation assigned variantKey on, when the client renders the surface and posts an exposure with the same flag and variant identifiers, then an exposure row is queued for recording
  - Given an exposure row missing entityID, when the batch is posted, then that row appears in errors with its index and the rest are processed
- `EXP-UC02` [P1] Operator enables impression recording for one flag only (EXP-R06, EXP-R08, EXP-R09)
  - Given recorder enabled globally and flag A has dataRecordsEnabled true while flag B does not, when exposures arrive for both, then only flag A rows are recorded and loggedCount reflects only those
  - Given the global recorder is disabled, when valid exposures arrive, then the response is 200 with loggedCount 0
- `EXP-UC03` [P2] Client flushes exposures on page unload (EXP-R01, EXP-R02, EXP-R03)
  - Given 150 queued exposures with default configuration, when the client posts them in one request, then the request is rejected for exceeding the batch size
  - Given exposures split into batches of 100, when each batch posts, then per-row errors are isolated to their batch

## runtime (RUN) - Flag snapshots, eval cache freshness, eval-only mode, optional transport auth, path traversal guard and mutation notifications.
- **FlagSnapshot**: id, flag_id, updated_by, flag_json, created_at
- **EvalCache**: lookup_by_flag_id, lookup_by_flag_key, lookup_by_tags, max_snapshot_id
- **Notification**: operation, component_type, component_id, component_key, subject, flag_snapshot_id, timestamp
- States FlagSnapshot: written -> polled -> superseded
- States EvalCache: stale -> rebuilding -> fresh
- States Notification: committed -> dispatched -> delivered | failed
- `RUN-R01` Every mutating write to flags or their children runs in one transaction that stores a flag_snapshot row containing the full flag JSON, the acting subject and the new snapshot id on the flag.
- `RUN-R02` The eval cache rebuilds its lookup maps only when the maximum flag_snapshot id changes; unchanged max id skips the rebuild on database drivers.
- `RUN-R03` GET flags snapshots max_id exposes the current maximum snapshot id so external consumers can poll for configuration changes.
- `RUN-R04` Eval-only mode, forced by the json_file and json_http drivers or FLAGR_EVAL_ONLY_MODE, registers no CRUD routes; reads under the flags API return 501 and writes return 403.
- `RUN-R05` In eval-only mode there is no snapshot table, so the eval cache refetches the JSON source on every poll interval and health reports evalOnlyMode true.
- `RUN-R06` When JWT auth is enabled, whitelisted path prefixes (health, evaluation, exposures, static) bypass authentication and a missing token yields a 307 redirect or 401 depending on configuration.
- `RUN-R07` When basic auth is enabled, the same whitelist applies and requests must present the configured username and password.
- `RUN-R08` Any request path containing a dot-dot segment, including URL-encoded or double-encoded forms and backslash separators, is rejected with 401 before authentication or route matching.
- `RUN-R09` The export endpoint serves the current eval cache as JSON so eval-only deployments and the read-only UI can read flag configuration without CRUD APIs.
- `RUN-R10` After a mutation transaction commits, a notification carrying operation, component type and id, subject and snapshot id is dispatched asynchronously; webhook delivery retries with backoff and never fails the API request.
- `RUN-R11` Notification webhooks POST a JSON payload containing a unified diff between the previous and new flag JSON to the configured webhook URL.

**Stories:**
- `RUN-UC01` [P1] External consumer tracks flag changes via snapshots (RUN-R01, RUN-R02, RUN-R03)
  - Given a flag update commits, when an external poller reads max_id, then the value increases and the next eval cache poll rebuilds lookups
  - Given no writes occurred between polls, when the cache refreshes, then the max id is unchanged and the rebuild is skipped
- `RUN-UC02` [P1] Operator deploys Flagr as a read-only eval edge (RUN-R04, RUN-R05, RUN-R09)
  - Given the json_file driver, when a client calls POST evaluation, then evaluation works while POST flags returns 403 and GET flags returns 501
  - Given the eval-only UI loads, when it reads health, then evalOnlyMode true makes it render read-only flag browsing from the export endpoint
- `RUN-UC03` [P2] Operator protects the admin API with JWT (RUN-R06, RUN-R07, RUN-R08)
  - Given JWT auth enabled, when an unauthenticated client posts to evaluation, then the whitelist allows it without a token
  - Given JWT auth enabled, when an unauthenticated client calls a CRUD route, then the request is rejected or redirected per configuration
  - Given a path like /api/v1/health/../flags, when any client requests it, then it is rejected with 401 before routing
- `RUN-UC04` [P2] Downstream system receives flag change webhooks (RUN-R10, RUN-R11)
  - Given a flag segment is updated, when the transaction commits, then an async notification is dispatched with the diff payload
  - Given the webhook endpoint is down, when delivery retries exhaust, then the API response remains successful

## Non-functional
- `NF01` Hot-path evaluation reads only the in-memory eval cache, which rebuilds on a configurable refresh interval (default 3s) after detecting a new max flag snapshot id.
- `NF02` Evaluation, batch evaluation and exposure are unauthenticated by default and can be whitelisted alongside health and static paths when JWT or basic auth is enabled.
- `NF03` Recorded rows carry the flagSnapshotID so downstream analysis can correlate an evaluation to the exact flag configuration version.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream checkr/flagr at commit 18ad0f4ffb2437e081628924bc3ac3cac480a539 on main; the repository is Apache-2.0 licensed Go.
- `A02` Behavior gated by environment variables is recorded with their defaults from the config package; deployment-specific tuning is out of scope.
- `A03` The spec targets the REST evaluation/exposure contract and CRUD semantics; the generated Swagger models are treated as the shape authority.
- `A04` Segment deletion is recorded as a soft delete; cascade behavior toward constraint and distribution rows is left to database foreign keys and is not asserted as a rule.

## Constraints
- **team**: na: upstream open-source community project (checkr); no fixed delivery team
- **deadline**: na: continuous upstream development on main
- **budget_monthly**: na: self-hosted feature flag service; data sinks billed by the deploying team
- **infra_allowed**: ['single Go binary', 'MySQL or PostgreSQL', 'in-memory eval cache', 'optional stream/warehouse data sinks']
- **infra_forbidden**: ['kubernetes', 'service-mesh']

## Technical plan
- **backend**: Go services: REST + gRPC API, evaluation engine, data recorder and notifier
- **database**: GORM over MySQL or PostgreSQL for flags, segments and snapshots
- **eval_cache**: In-process lookup maps by flag id, key and tags rebuilt only when max flag_snapshot id changes
- **jobs**: Async notification dispatch with webhook retries; scheduled eval-cache refresh
- **api**: REST evaluation/exposure/CRUD plus gRPC; optional JWT or basic auth with path whitelist
- **integrations**: Pluggable flag JSON sources (file/http drivers), notification webhooks, gated data recorder sinks
- `D01` In-memory eval cache rebuilt only when the maximum flag_snapshot id changes
  - because: Hot-path evaluation must not hit the database; NF01 requires cache-only reads
  - rejected: Per-request database reads for flag configuration
  - accepted_loss: Results can be stale up to the refresh interval (default 3s)
  - revisit_when: Evaluation freshness SLOs tighten below the poll interval
- `D02` Every mutation stores a full flag JSON snapshot in the same transaction
  - because: Eval cache rebuilds and downstream analysis need one consistent config version per change (RUN-R01, NF03)
  - rejected: Row-level change events as the source of truth for config
  - accepted_loss: Snapshot storage grows with every mutation
  - revisit_when: Flag count or mutation volume makes snapshots costly
- `D03` Deterministic CRC32 bucketing over 1000 buckets salted by flag id
  - because: The same entity must always evaluate to the same variant for a given flag (EVL-R07)
  - rejected: Random or time-based variant assignment
  - accepted_loss: 1000-bucket granularity limits sub-0.1% rollouts
  - revisit_when: Finer rollout percentages are required
- `D04` Pluggable flag source drivers including eval-only file/http modes
  - because: CDN-style deployments serve flags without CRUD APIs; RUN-R04/RUN-R05 define the eval-only contract
  - rejected: Single database-backed configuration mode
  - accepted_loss: Eval-only mode loses snapshot versioning and CRUD management
  - revisit_when: Eval-only consumers need snapshot-id correlation guarantees

## Data model
- **EvalContext**: entity_id: int, entity_type: text, entity_context: text, enable_debug: bool, flag_id: int, flag_key: text, flag_tags: text, flag_tags_operator: text
  - flag_id -> Flag (many-to-one)
- **EvalResult**: flag_id: int, flag_key: text, flag_snapshot_id: int, segment_id: int, variant_id: int, variant_key: text, variant_attachment: text, flag_tags: text, timestamp: timestamp, record_source: text, data_records_enabled: bool, eval_debug_log: text
  - flag_id -> Flag (many-to-one)
  - flag_snapshot_id -> FlagSnapshot (many-to-one)
  - segment_id -> Segment (many-to-one)
  - variant_id -> Variant (many-to-one)
- **Exposure**: flag_id: int, flag_key: text, variant_id: int, variant_key: text, entity_id: int, entity_type: text, entity_context: text, flag_snapshot_id: int, timestamp: timestamp
  - flag_id -> Flag (many-to-one)
  - variant_id -> Variant (many-to-one)
  - flag_snapshot_id -> FlagSnapshot (many-to-one)
- **ExposureRowError**: index: int, message: text
- **DataRecord**: flag_id: int, flag_key: text, flag_snapshot_id: int, variant_id: int, variant_key: text, entity_id: int, entity_type: text, entity_context: text, timestamp: timestamp, record_source: text
  - flag_id -> Flag (many-to-one)
  - flag_snapshot_id -> FlagSnapshot (many-to-one)
  - variant_id -> Variant (many-to-one)
- **Flag**: id: int, key: text, description: text, created_by: text, updated_by: text, enabled: bool, data_records_enabled: bool, entity_type: text, snapshot_id: int, notes: text, deleted_at: timestamp
  - entity_type -> FlagEntityType (many-to-one)
  - snapshot_id -> FlagSnapshot (many-to-one)
- **Variant**: id: int, flag_id: int, key: text, attachment: text
  - flag_id -> Flag (many-to-one)
- **Tag**: id: int, value: text, deleted_at: timestamp
- **FlagEntityType**: id: int, key: text
- **FlagSnapshot**: id: int, flag_id: int, updated_by: text, flag_json: text, created_at: timestamp
  - flag_id -> Flag (many-to-one)
- **EvalCache**: lookup_by_flag_id: int, lookup_by_flag_key: text, lookup_by_tags: text, max_snapshot_id: int
- **Notification**: operation: decimal, component_type: text, component_id: int, component_key: text, subject: text, flag_snapshot_id: int, timestamp: timestamp
  - flag_snapshot_id -> FlagSnapshot (many-to-one)
- **Segment**: id: int, flag_id: int, description: text, rank: int, rollout_percent: decimal, deleted_at: timestamp
  - flag_id -> Flag (many-to-one)
- **Constraint**: id: int, segment_id: int, property: text, operator: text, value: text
  - segment_id -> Segment (many-to-one)
- **Distribution**: id: int, segment_id: int, variant_id: int, variant_key: text, percent: decimal, bitmap: text
  - segment_id -> Segment (many-to-one)
  - variant_id -> Variant (many-to-one)

## Contracts
- Contract `evaluation_api` [http] API client -> evaluation (E, V, L, -, R, 0, 1, ,,  , E, V, L, -, R, 0, 3, ,,  , E, V, L, -, R, 0, 7, ,,  , E, V, L, -, R, 1, 0)
  - idempotency: Evaluation is read-only; deterministic bucketing makes repeated calls return the same variant
- Contract `exposure_api` [http] SDK client -> exposure (E, X, P, -, R, 0, 1, ,,  , E, X, P, -, R, 0, 3, ,,  , E, X, P, -, R, 0, 4)
  - idempotency: Per-row errors are reported without failing the batch; valid rows still process with HTTP 200
- Contract `flag_crud` [http] Operator -> flags -> segments (F, L, G, -, R, 0, 1, ,,  , F, L, G, -, R, 0, 2, ,,  , S, E, G, -, R, 0, 7, ,,  , R, U, N, -, R, 0, 1)
  - idempotency: Mutations run in one transaction writing a flag_snapshot; duplicate keys are rejected
- Contract `notifications` [event] runtime -> Webhook endpoints (R, U, N, -, R, 1, 0, ,,  , R, U, N, -, R, 1, 1)
  - idempotency: Each mutation dispatches a notification carrying operation, component id and snapshot id; webhook delivery retries with backoff
  - on_failure: Webhook delivery retries with backoff and never fails the already-committed API request (RUN-R10)
- Contract `data_recorder` [queue] ['evaluation', 'exposure'] -> Data recorder sinks (E, V, L, -, R, 1, 2, ,,  , E, X, P, -, R, 0, 6, ,,  , E, X, P, -, R, 0, 7, ,,  , E, X, P, -, R, 0, 8, ,,  , E, X, P, -, R, 0, 9)
  - idempotency: Recorded rows carry flagSnapshotID and recordSource (evaluation vs exposure); same record frame for both
  - on_failure: Recording requires three gates: global recorder enabled, active recorder type and flag dataRecordsEnabled; closed gates return 200 with loggedCount 0
- Contract `snapshot_export` [http] runtime -> Eval-only consumers (R, U, N, -, R, 0, 3, ,,  , R, U, N, -, R, 0, 9)
  - idempotency: Consumers poll max snapshot id and fetch the eval cache JSON to detect configuration changes

---
Gate status: OK
