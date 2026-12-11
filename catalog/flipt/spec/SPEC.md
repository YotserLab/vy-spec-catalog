# Spec (generated; do not edit)

**Git-native feature flag platform where operators define flags and rollout rules as versioned YAML and applications evaluate them per entity.**  (size M)

**Users:** operator: Person who authors flag, segment and rule definitions in YAML files committed to the configured storage; api_client: Application or SDK that calls evaluation endpoints for variant or boolean flags, optionally pinning a revision; admin: Operator who configures environments, authentication methods and authorization policies; sdk_consumer: Client-side evaluator that downloads whole namespace evaluation snapshots instead of calling per-flag evaluation; user: Authenticated caller who manages their own authentication records

**Scope:** flag documents with types, variants, attachments, default variant and metadata; segments with match types and typed constraints; rank-ordered rules with AND/OR segment operators and weighted distributions; boolean flag rollouts with segment and threshold types; namespaces, environments backed by git/filesystem storage, SCM sync and revision references; server evaluation for variant and boolean flags, batch evaluation, OFREP and OpenFeature surfaces, evaluation snapshots and analytics events; authentication methods and Rego-based authorization

**Out of scope:** the React admin UI screens and visual flag editor; Pro-tier features behind the commercial license (COSS providers such as Vault secrets); client SDK evaluation internals for Go, JavaScript and other languages; SCM provider webhook payload verification details beyond sync triggering; storage engine internals of git and filesystem watchers beyond documented behavior

## flags (FLG) - Flag document model, variant definitions, attachments, default variant and CUE schema validation at ingestion.
- **Flag**: key, type, name, description, enabled, default_variant, metadata, created_at, updated_at
- **Variant**: key, name, description, attachment, default
- States Flag: authored -> validated -> synced -> evaluated
- `FLG-R01` A flag document requires a key; type defaults to VARIANT_FLAG_TYPE unless explicitly set to BOOLEAN_FLAG_TYPE.
- `FLG-R02` Flag documents are validated against a versioned CUE schema at ingestion and invalid documents are rejected with file and line locations.
- `FLG-R03` A document without an explicit version is evaluated against the 1.5 schema fallback; explicit version values select the matching schema.
- `FLG-R04` YAML streams may contain multiple documents per file and each document is validated independently.
- `FLG-R05` A variant flag may declare a default_variant that is returned when no rule matches, and it must reference an existing variant key.
- `FLG-R06` A variant attachment is an arbitrary JSON value returned verbatim on evaluation when that variant is selected.
- `FLG-R07` Flag enabled false disables variant rule evaluation and boolean rollout evaluation, though a configured default_variant or flag-level enabled value can still be returned.
- `FLG-R08` Flag metadata is an arbitrary JSON object stored with the flag and exposed through management reads.
- `FLG-R09` Namespaces default to the literal default when a document omits the namespace field.
- `FLG-R10` Flag reads and evaluation are scoped by environment and namespace; requesting a flag that does not exist returns a not-found error.

**Stories:**
- `FLG-UC01` [P1] Operator authors a variant flag with a default and attachments (FLG-R01, FLG-R02, FLG-R05, FLG-R06)
  - Given a valid YAML flag document with two variants and default_variant set, when it passes schema validation, then the flag is available for evaluation
  - Given default_variant referencing a missing variant key, when evaluation runs, then the request fails with a default variant not found error
- `FLG-UC02` [P1] Operator commits an invalid flag document (FLG-R02, FLG-R03, FLG-R04)
  - Given a document violating the schema, when ingestion runs, then validation fails naming the file and line of the violation
  - Given a stream with one valid and one invalid document, when validation runs, then the invalid document is reported with its own offset
- `FLG-UC03` [P2] Client evaluates a flag whose rules do not match (FLG-R05, FLG-R07)
  - Given an enabled variant flag with default_variant control and no matching rule, when evaluated, then variantKey control is returned with reason DEFAULT
  - Given a disabled variant flag with default_variant, when evaluated, then match is false with reason FLAG_DISABLED but the default variant is still returned

## segments (SEG) - Segment definitions with ANY/ALL match types and typed constraints evaluated against entity context.
- **Segment**: key, name, description, match_type, constraints
- **Constraint**: type, property, operator, value, description
- States Segment: authored -> validated -> synced -> evaluated
- `SEG-R01` A segment declares match_type ANY_MATCH_TYPE or ALL_MATCH_TYPE controlling whether one or all constraints must match.
- `SEG-R02` A segment with zero constraints and ANY match type matches every entity; with ALL match type it also matches because zero constraints trivially satisfy all.
- `SEG-R03` Constraint types are STRING, NUMBER, BOOLEAN, DATETIME or ENTITY_ID comparison; ENTITY_ID compares against the request entity ID rather than context.
- `SEG-R04` String constraints support eq, neq, prefix, suffix, contains, notcontains, empty, notempty, isoneof and isnotoneof operators.
- `SEG-R05` Number and datetime constraints support eq, neq, lt, lte, gt, gte plus isoneof and isnotoneof; scalar comparisons pre-parse the value at snapshot build.
- `SEG-R06` Boolean constraints support present and notpresent semantics for truthy evaluation.
- `SEG-R07` isoneof and isnotoneof values are JSON arrays pre-parsed into sets at evaluation preparation; malformed arrays fail preparation.
- `SEG-R08` A constraint whose context property is absent evaluates as empty and fails eq-style matches but passes empty/notpresent checks.
- `SEG-R09` A constraint evaluation error does not abort the segment; remaining constraints are still evaluated and match counting continues.
- `SEG-R10` ANY match type short-circuits on the first matching constraint; ALL match type short-circuits on the first non-match.

**Stories:**
- `SEG-UC01` [P1] Operator defines an audience segment (SEG-R01, SEG-R03, SEG-R04)
  - Given a segment with match_type ANY and constraints on plan eq pro and country eq US, when an entity matches either, then the segment matches
  - Given match_type ALL with the same constraints, when an entity matches only one, then the segment does not match
- `SEG-UC02` [P1] Operator targets entities by ID (SEG-R03)
  - Given a constraint of type ENTITY_ID with operator eq, when evaluated, then it compares against the request entityId rather than any context property
- `SEG-UC03` [P2] Operator uses set membership constraints (SEG-R07, SEG-R10)
  - Given a string constraint isoneof with value ["a","b"], when the context property is b, then the constraint matches
  - Given a malformed isoneof value that is not a JSON array, when the evaluation snapshot is prepared, then preparation fails

## rules (RUL) - Rank-ordered evaluation rules with AND/OR segment operators and weighted variant distributions, plus boolean flag rollout definitions.
- **Rule**: id, flag_key, rank, segment_operator, segments, distributions
- **Distribution**: variant, rollout
- **Rollout**: rank, type, description, segment, threshold
- States Rule: authored -> validated -> synced -> evaluated
- States Rollout: authored -> validated -> synced -> evaluated
- `RUL-R01` Rules are evaluated in ascending rank order and the first rule whose segment condition matches claims the entity.
- `RUL-R02` A rule with segment_operator OR matches when at least one referenced segment matches; AND requires every referenced segment to match.
- `RUL-R03` Rules and boolean rollouts must be stored in non-decreasing rank order; an out-of-order rank fails evaluation with an invalid error.
- `RUL-R04` A matched rule with no distributions having rollout greater than zero returns match true with no variant key.
- `RUL-R05` Distribution weights are normalized at evaluation time so only rollout values above zero participate and their sum is rescaled to 100 percent.
- `RUL-R06` Variant selection buckets crc32(entityId + flagKey) over 1000 buckets against cumulative normalized rollout boundaries; a bucket past the last distribution yields match false.
- `RUL-R07` The last distribution always receives the final bucket boundary so cumulative rounding cannot strand entities.
- `RUL-R08` A boolean flag evaluates rank-ordered rollouts; a segment rollout returns its configured value when its segment condition matches.
- `RUL-R09` A threshold rollout computes crc32(entityId + flagKey) modulo 100 and matches when the value is below the configured percentage, returning the rollout value.
- `RUL-R10` Boolean rollouts that do not match fall through in rank order; when none match, the response returns the flag-level enabled value with reason DEFAULT.
- `RUL-R11` A disabled boolean flag with no rollouts returns enabled false with reason FLAG_DISABLED; a disabled flag with rollouts still evaluates them.
- `RUL-R12` Segment references inside rules and rollouts resolve against segments defined in the same namespace snapshot.

**Stories:**
- `RUL-UC01` [P1] Operator splits traffic across variants by rule (RUL-R01, RUL-R05, RUL-R06)
  - Given a matched rule with distributions a=25 and b=75, when entities evaluate, then roughly a quarter land on variant a deterministically by entity ID
  - Given two rules with ranks 1 and 2 where rank 1 matches, when evaluated, then only rank 1's distributions run
- `RUL-UC02` [P1] Operator requires all segments in a rule (RUL-R02, RUL-R12)
  - Given a rule with segment_operator AND referencing segments beta and internal, when an entity matches only beta, then the rule does not match and evaluation continues
- `RUL-UC03` [P1] Operator ramps a boolean flag by percentage (RUL-R08, RUL-R09, RUL-R10)
  - Given a threshold rollout at 30 percent value true, when the same entity evaluates repeatedly, then it consistently returns true for about 30 percent of entity IDs
  - Given no rollout matches, when evaluated, then enabled equals the flag-level enabled value with reason DEFAULT
- `RUL-UC04` [P2] Operator misorders rule ranks in a file (RUL-R03)
  - Given rules stored out of rank order, when evaluation reaches the inversion, then the request fails with an out-of-order rank error

## environments (ENV) - Namespaces, environment configuration, git and filesystem storage backends, SCM synchronization and revision references.
- **Environment**: name, default, storage, directory, scm
- **Namespace**: key, name, description, labels
- **EnvironmentStorage**: type, repository, branch, path
- States Environment: configured -> synced -> serving | stale
- States Namespace: declared -> populated -> empty
- `ENV-R01` An environment requires a unique name and maps to a storage backend plus directory; a single configured environment becomes the default automatically.
- `ENV-R02` Environment SCM type must be one of github, gitea, gitlab, azure or bitbucket; any other value fails configuration validation.
- `ENV-R03` An SCM webhook requires a secret, which may reference an external secrets provider resolved at startup.
- `ENV-R04` Namespace keys default to the literal default when flag documents omit the namespace field.
- `ENV-R05` Git is the primary storage backend for v2; the filesystem backend serves local development and cloud object storage is used for configuration rather than flag state.
- `ENV-R06` SCM push webhooks trigger environment synchronization so committed flag changes propagate without manual reload.
- `ENV-R07` Evaluation and read requests accept an optional reference that pins an indirect revision such as a branch or tag instead of always reading the latest state.
- `ENV-R08` A request may target a specific environment key; an unknown environment key fails resolution with not found.
- `ENV-R09` Namespaces are first-class containers listed and managed independently of flags, with their own key, name, description and labels.
- `ENV-R10` Multiple YAML documents across files in an environment directory are merged into one namespace snapshot at build time.

**Stories:**
- `ENV-UC01` [P1] Operator runs separate environments for staging and production (ENV-R01, ENV-R08)
  - Given two environments configured with different storage locations, when a client evaluates against each key, then each resolves its own flag snapshot
  - Given a request for an unconfigured environment key, when evaluation runs, then it fails with environment not found
- `ENV-UC02` [P1] Operator pins evaluation to a specific revision (ENV-R07)
  - Given an environment backed by git, when a request supplies a reference, then evaluation reads flag state at that revision rather than the newest commit
- `ENV-UC03` [P2] Operator relies on namespace isolation inside one environment (ENV-R04, ENV-R09, ENV-R10)
  - Given documents declaring namespace billing and others omitting it, when the snapshot builds, then billing flags and default namespace flags coexist without collision
- `ENV-UC04` [P2] Operator connects an SCM repository with webhook sync (ENV-R02, ENV-R03, ENV-R06)
  - Given an environment with scm type github and a webhook secret, when the provider pushes a commit, then the environment resynchronizes its flag snapshot
  - Given scm type svn, when configuration validates, then it is rejected as an unexpected SCM type

## evaluation (EVL) - Server-side variant and boolean evaluation, batch requests, reason codes, OFREP and OpenFeature surfaces, namespace snapshots and analytics events.
- **EvaluationRequest**: namespace_key, flag_key, entity_id, request_id, context, reference
- **EvaluationResponse**: flag_key, request_id, match, reason, variant_key, variant_attachment, enabled, segment_keys
- **EvaluationSnapshot**: namespace_key, flags, segments
- States EvaluationRequest: received -> resolved -> evaluated -> responded
- States EvaluationSnapshot: built -> served -> refreshed
- `EVL-R01` Variant evaluation resolves the flag by namespace and key at the requested reference, returning not found when absent.
- `EVL-R02` Every evaluation response echoes the request ID and a reason code: DEFAULT, FLAG_DISABLED or MATCH.
- `EVL-R03` Variant evaluation applies the flag default_variant first, then overrides it only when a rule matches and yields a variant.
- `EVL-R04` Boolean evaluation returns enabled plus reason; when nothing matches it falls back to the flag-level enabled value.
- `EVL-R05` Batch evaluation evaluates each request independently and returns per-request responses; a failing request does not abort the batch.
- `EVL-R06` Evaluation emits analytics events tagged with environment, namespace, flag and entity for downstream analytics sinks.
- `EVL-R07` Server metrics record evaluation totals, results by match/reason/segments/value and latency when metrics are enabled.
- `EVL-R08` A full namespace evaluation snapshot can be served so client-side evaluators fetch all flags and segments in one payload.
- `EVL-R09` OFREP and OpenFeature-compatible endpoints expose the same evaluation semantics to standards-based SDKs.
- `EVL-R10` Evaluation context is a flat map of string properties matched by segment constraints; the entity ID is evaluated separately for ENTITY_ID constraints.

**Stories:**
- `EVL-UC01` [P1] Application evaluates a variant flag for an entity (EVL-R01, EVL-R02, EVL-R03)
  - Given an enabled variant flag with a matching rule, when evaluated with entity context, then the response carries variantKey, attachment and reason MATCH
  - Given no rule matches, when evaluated, then the response carries the default variant with reason DEFAULT
- `EVL-UC02` [P1] Application evaluates a boolean flag (EVL-R02, EVL-R04)
  - Given a boolean flag whose threshold rollout matches the entity, when evaluated, then enabled reflects the rollout value with reason MATCH
  - Given no rollout matches, when evaluated, then enabled equals the flag-level enabled value with reason DEFAULT
- `EVL-UC03` [P1] Client batches evaluations across flags (EVL-R05, EVL-R10)
  - Given a batch of requests for different flags and entities, when evaluated, then each request receives its own response without cross-contamination
- `EVL-UC04` [P2] Edge SDK consumes a namespace snapshot (EVL-R08, EVL-R09)
  - Given a populated namespace, when a client requests its evaluation snapshot, then it receives all flags and segments needed for local evaluation
  - Given an OpenFeature SDK, when it evaluates through the OFREP surface, then it receives the same variant or boolean outcome as the native API

## access (ACC) - Authentication methods (token, OIDC, Kubernetes, GitHub, JWT), authentication lifecycle and Rego-based authorization.
- **Authentication**: subject, method, provider, metadata, expires_at, created_at
- **AuthenticationMethod**: method, enabled
- **AuthorizationPolicy**: name, rego_source
- States Authentication: issued -> active -> expired | revoked
- States AuthorizationPolicy: authored -> loaded -> enforced
- `ACC-R01` Supported authentication methods are token, OIDC, Kubernetes service account, GitHub and JWT; each method can be enabled or disabled independently.
- `ACC-R02` OIDC authentication runs an authorize/callback/revoke flow per configured provider.
- `ACC-R03` Kubernetes authentication validates service account tokens presented to the dedicated endpoint.
- `ACC-R04` GitHub authentication exchanges the provider flow for a Flipt authentication.
- `ACC-R05` JWT authentication validates bearer tokens against configured issuer rules.
- `ACC-R06` Issued authentications carry subject, method and metadata and can be listed, deleted by administrators or self-revoked and self-expired by the owner.
- `ACC-R07` Authorization decisions are evaluated by a Rego policy engine; requests pass through an authorization interceptor when policies are configured.
- `ACC-R08` Public endpoints such as listing authentication methods are reachable without an authentication.

**Stories:**
- `ACC-UC01` [P1] User signs in via OIDC provider (ACC-R01, ACC-R02, ACC-R06)
  - Given OIDC enabled with a provider, when the user completes authorize and callback, then an authentication record is issued for the subject
  - Given the authentication exists, when the user calls revoke self, then the record is revoked
- `ACC-UC02` [P1] Service account authenticates via Kubernetes token (ACC-R03, ACC-R06)
  - Given Kubernetes auth enabled, when a pod presents its service account token, then an authentication is issued bound to the service account subject
- `ACC-UC03` [P2] Admin restricts API access with Rego policies (ACC-R07, ACC-R08)
  - Given authorization policies configured, when a request lacks the required permission, then the interceptor denies it
  - Given no policies are required for a public route, when an anonymous client lists authentication methods, then the request succeeds

## Non-functional
- `NF01` Evaluation is deterministic per entity: bucketing uses CRC32 over 1000 buckets salted by entity ID and flag key (variant) or entity ID and flag key modulo 100 (boolean threshold).
- `NF02` Flag definitions are validated against versioned CUE schemas at ingestion; invalid documents are rejected with file and line locations before reaching evaluation.
- `NF03` gRPC is the primary interface; the REST API is an HTTP gateway generated over the same service definitions.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream flipt-io/flipt at commit aa30cb5d4d90e6a39f655cf3cb9eb64976d3d828 on the v2 branch; the server carries Fair Core License FCL-1.0-MIT.
- `A02` Behavior gated behind the commercial license (internal/coss providers) is recorded only where the open-source paths expose it.
- `A03` The proto definitions under rpc/ are treated as the contract authority for request and response shapes.

## Constraints
- **team**: Flipt (fluxcd-adjacent OSS) engineering team
- **deadline**: na: rolling releases on main
- **budget_monthly**: na: open-source project; Pro features are commercial and out of scope
- **infra_allowed**: ['git repository storage', 'filesystem storage', 'SQL databases (Postgres/MySQL/SQLite/CockroachDB)', 'DynamoDB for Pro tier']
- **infra_forbidden**: ['Kafka', 'Elasticsearch']

## Technical plan
- **server**: Go single binary exposing gRPC plus grpc-gateway HTTP/JSON, OFREP and OpenFeature endpoints
- **storage**: pluggable backends: git (primary for v2), filesystem, SQL databases, DynamoDB
- **schema**: versioned CUE schemas validating flag YAML documents at ingestion
- **authz**: Rego (OPA) authorization policies evaluated per request
- **frontend**: React admin UI (out of scope)
- `D01` Use git as the primary storage backend for v2, with filesystem and SQL as alternatives
  - because: ENV-R05 documents git as primary; versioned YAML gives reviewable, auditable flag changes
  - rejected: database-only storage for flag definitions
  - accepted_loss: git operations on the read path are mitigated by built evaluation snapshots
  - revisit_when: evaluation latency requires a dedicated cache layer
- `D02` Serve whole-namespace evaluation snapshots to client-side evaluators
  - because: EVL-R08 lets clients fetch all flags and segments in one payload instead of per-flag calls
  - rejected: per-flag remote evaluation from every client
  - accepted_loss: clients can run stale snapshots between polls
  - revisit_when: snapshot size or freshness becomes an issue
- `D03` Evaluate rank-ordered first-match rules with normalized rollout weights and crc32 entity bucketing
  - because: RUL-R01..RUL-R09 give deterministic, allocation-free evaluation
  - rejected: random or stateful per-request allocation
  - accepted_loss: authors must keep rule ranks non-decreasing
  - revisit_when: rulesets grow beyond comfortable rank management
- `D04` Evaluate authorization with Rego policies through an interceptor
  - because: ACC-R07 needs a flexible policy engine beyond fixed roles
  - rejected: hard-coded RBAC role checks
  - accepted_loss: operators must author and maintain Rego policies
  - revisit_when: simple RBAC suffices for most deployments

## Data model
- **Authentication**: subject, method, provider, metadata, expires_at, created_at
  - method -> AuthenticationMethod (many-to-one)
- **AuthenticationMethod**: method, enabled
- **AuthorizationPolicy**: name, rego_source
- **Environment**: name, default, storage, directory, scm
- **Namespace**: key, name, description, labels
- **EnvironmentStorage**: type, repository, branch, path
- **EvaluationRequest**: namespace_key, flag_key, entity_id, request_id, context, reference
  - namespace_key -> Namespace (many-to-one)
- **EvaluationResponse**: flag_key, request_id, match, reason, variant_key, variant_attachment, enabled, segment_keys
  - namespace_key -> Namespace (many-to-one)
- **EvaluationSnapshot**: namespace_key, flags, segments
  - namespace_key -> Namespace (many-to-one)
- **Flag**: key, type, name, description, enabled, default_variant, metadata, created_at, updated_at
- **Variant**: key, name, description, attachment, default
  - flag_key -> Flag (many-to-one)
- **Rule**: id, flag_key, rank, segment_operator, segments, distributions
  - flag_key -> Flag (many-to-one)
  - segments -> Segment (many-to-one)
- **Distribution**: variant, rollout
  - variant -> Variant (many-to-one)
- **Rollout**: rank, type, description, segment, threshold
  - segment -> Segment (many-to-one)
- **Segment**: key, name, description, match_type, constraints
- **Constraint**: type, property, operator, value, description

## Contracts
- Contract `flag_evaluation_api` [http] evaluation -> Flipt SDK clients and applications (EVL-R01, EVL-R02, EVL-R03, EVL-R04, EVL-R05, EVL-R09, EVL-R10)
  - idempotency: evaluation is a pure read; request_id is echoed for correlation
- Contract `evaluation_snapshot` [http] evaluation -> Client-side evaluators (EVL-R08, ENV-R07)
  - idempotency: snapshot is a consistent point-in-time read of a namespace at a reference
- Contract `scm_sync` [event] environments -> SCM providers (GitHub/GitLab/Gitea/Azure/Bitbucket) (ENV-R02, ENV-R03, ENV-R06)
  - idempotency: webhook sync converges to the committed revision; duplicate deliveries are harmless
  - on_failure: a failed sync leaves the last good snapshot in place; a manual reconcile re-triggers sync (ENV-R06)
- Contract `authentication_flows` [http] access -> Identity providers (OIDC/GitHub/JWT/Kubernetes) (ACC-R01, ACC-R02, ACC-R05, ACC-R06)
  - idempotency: authorize/callback exchanges are single-use; issued authentications carry expiry
- Contract `analytics_events` [event] evaluation -> Analytics sinks (EVL-R06, EVL-R07)
  - idempotency: each evaluation emits at most one analytics event
  - on_failure: analytics emission is best-effort and must never fail the evaluation response (EVL-R06)

---
Gate status: OK
