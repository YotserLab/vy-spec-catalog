# Spec (generated; do not edit)

**Open-source feature-flag platform where product teams manage feature toggles per project and environment, attach validated activation strategies and archive flags safely.**  (size M)

**Users:** editor: Project member who creates flags and configures activation strategies per environment; admin: Instance or project administrator who manages projects, environments and resource limits; sdk_client: Application SDK that polls feature configurations and evaluates strategies locally

**Scope:** feature flag lifecycle, project scoping, archiving constraints and dependency protection; activation strategy validation, flexibleRollout defaults, constraints and variant weight normalization; per-environment enablement, sort order and project default stickiness

**Out of scope:** enterprise features such as change requests, SSO, signals, insights and release plans; user authentication, tokens, sessions and RBAC permission internals; server-side client evaluation caching and metrics aggregation; frontend SPA rendering, dialogs and tracking; addons, webhooks and outbound integrations

## flags (FLG) - Feature flag lifecycle, project ownership, archiving rules and dependency protection.
- **FeatureToggle**: name, project, description, type, archived, archivedAt, impressionData, createdAt
- **DependentFeature**: parent, child, enabled, variants
- States FeatureToggle: active -> archived -> revived | deleted
- `FLG-R01` Every feature flag has a unique name and belongs to exactly one project.
- `FLG-R02` Mutating operations on a flag validate that the flag is not archived; operating on an archived flag raises an archived-feature error.
- `FLG-R03` A flag cannot be archived or deleted while other flags depend on it, checked both through direct children and orphan-parent validation for batch operations.
- `FLG-R04` Archiving does not delete the flag row; it records archived state and archivedAt so the flag can be revived.
- `FLG-R05` Listing APIs can filter archived versus non-archived toggles explicitly rather than mixing them.
- `FLG-R06` Flags carry a type such as release, experiment, operational, kill-switch or permission that drives lifecycle expectations.
- `FLG-R07` Impression data collection is a per-flag boolean enabling client-side impression events.
- `FLG-R08` Strategy updates on a flag may not move the strategy to another project because projectId is immutable for activation strategies.
- `FLG-R09` Default flags can be created from templates that preserve placeholder parameters until a concrete destination project and flag are resolved.
- `FLG-R10` Batch archive and delete operations validate the whole set before mutating any row.

**Stories:**
- `FLG-UC01` [P1] Editor archives a standalone flag (FLG-R03, FLG-R04)
  - Given a flag with no dependent children, when the editor archives it, then archivedAt is stamped and the row persists
  - Given a flag with a dependent child, when the editor archives it, then the operation is rejected
- `FLG-UC02` [P1] Automation updates an archived flag (FLG-R02)
  - Given an archived flag, when any mutation targets it, then an archived-feature error is raised
- `FLG-UC03` [P2] Operator lists active flags only (FLG-R05)
  - Given mixed archived and active flags, when the listing is filtered to active, then archived rows are excluded

## strategies (STR) - Activation strategy validation, flexibleRollout parameter defaults, constraint limits and variant weight normalization.
- **ActivationStrategy**: id, featureName, environment, projectId, name, title, disabled, sortOrder, parameters, constraints, segments, variants
- **Constraint**: contextName, operator, values, inverted, caseInsensitive
- **Variant**: name, weight, weightType, stickiness, payload
- States ActivationStrategy: defined -> normalized -> active | disabled
- `STR-R01` A strategy referencing an unknown strategy type name is rejected during validation before any persistence.
- `STR-R02` flexibleRollout strategies receive server-side defaults when parameters are missing: rollout defaults to the string 100, groupId defaults to the feature name, and stickiness falls back to the project default which itself defaults to default.
- `STR-R03` The number of strategies per feature environment is limited by instance resource limits and validation rejects configurations exceeding the limit.
- `STR-R04` Constraint count and per-constraint value count are limited; updates may keep pre-existing over-limit values unchanged but may not increase beyond the limits.
- `STR-R05` Variant weights are expressed in thousandths summing to 1000 for full traffic, and at least one variant must use the variable weight type.
- `STR-R06` When fixed variant weights exceed 1000 in total, validation fails with a traffic-distribution error; remaining weight is distributed among variable variants after sorting variants by name.
- `STR-R07` Variants are validated against the variant schema before weight normalization runs.
- `STR-R08` Constraint operators include set operators such as IN and NOT_IN, string operators, numeric comparisons, date operators and semver operators such as SEMVER_EQ, SEMVER_GT and SEMVER_LT.
- `STR-R09` Strategies can reference segments only when the destination project is allowed to access those segments.
- `STR-R10` Strategies without explicit sort order receive the next sort order within the same feature environment.
- `STR-R11` Templates validated without a destination keep unresolved parameter placeholders instead of applying defaults.
- `STR-R12` A disabled strategy is stored with its disabled flag so evaluation skips it without deleting configuration.

**Stories:**
- `STR-UC01` [P1] Editor adds a flexibleRollout strategy with partial parameters (STR-R02, STR-R10)
  - Given only rollout 25, when the strategy is normalized, then groupId is the feature name and stickiness the project default
  - Given no stickiness configured on the project, when normalization runs, then stickiness is the literal default
- `STR-UC02` [P1] Editor configures A/B variants (STR-R05, STR-R06, STR-R07)
  - Given two fixed variants summing to 1000 and no variable variant, when validation runs, then it fails requiring at least one variable variant
  - Given fixed weights totaling 1100, when validation runs, then a traffic-distribution error is raised
- `STR-UC03` [P2] Editor pushes constraints past the limit (STR-R03, STR-R04)
  - Given a configuration exceeding the constraint-value limit, when the update is new growth beyond the limit, then validation rejects it
  - Given an existing over-limit constraint, when the update keeps the same values, then validation permits it

## environments (ENV) - Per-environment enablement of flags, project settings such as default stickiness, and environment-scoped strategy state.
- **Environment**: name, type, protected, enabled, sortOrder
- **FeatureEnvironment**: featureName, environment, enabled, variants
- **ProjectSettings**: project, default_stickiness
- States FeatureEnvironment: disabled -> enabled -> disabled
- `ENV-R01` A feature flag is evaluated per environment: the same flag is independently enabled or disabled in each environment through feature-environment rows.
- `ENV-R02` Strategy configuration is stored per feature environment, so adding or changing a strategy never affects other environments of the same flag.
- `ENV-R03` Project-level default stickiness is stored in project settings and falls back to the literal default when unset.
- `ENV-R04` Environment-scoped variant overrides live on the feature-environment row separate from strategy-level variant definitions.
- `ENV-R05` Activation strategies cannot change project ownership because projectId is immutable once created.
- `ENV-R06` Strategy sort order is computed per feature environment, meaning orderings in different environments are independent sequences.
- `ENV-R07` Environments have a type and a protected flag that downstream licensing layers use to gate sensitive mutations.
- `ENV-R08` Disabling a flag in one environment must not alter its state in any other environment.

**Stories:**
- `ENV-UC01` [P1] Editor enables a flag in production only (ENV-R01, ENV-R02, ENV-R08)
  - Given a flag disabled everywhere, when the editor enables production, then development remains disabled
  - Given strategies exist in development, when production is enabled without strategies, then no strategy is copied implicitly
- `ENV-UC02` [P2] Project configures custom default stickiness (ENV-R03)
  - Given project stickiness sessionId, when a flexibleRollout strategy omits stickiness, then normalization uses sessionId

## Non-functional
- `NF01` Strategy mutations validate the resulting configuration against resource limits before persisting, so an update can never push a strategy past constraint or count limits.
- `NF02` Every mutation emits typed audit events that feed the audit log and read models transactionally with the write.
- `NF03` Strategy writes happen inside controller-demarcated transactions covering stores and event emission atomically.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit d466c2a on main; coverage is partial and limited to the stated focus.

## Constraints
- **team**: na: upstream is the open-source Unleash/unleash project with no fixed delivery team
- **deadline**: na: continuous open-source delivery, no fixed deadline
- **budget_monthly**: na: self-hosted open-source software; enterprise licensing is out of scope
- **infra_allowed**: ['postgresql', 'node.js runtime', 'docker-compose']
- **infra_forbidden**: ['managed-only services without a self-host path']

## Technical plan
- **backend**: Node.js/TypeScript server (src/lib) with Knex query builder over pg
- **database**: PostgreSQL as the single system of record for flags, strategies, environments and audit events
- **frontend**: React SPA in frontend/ for project, flag and strategy administration
- **api**: Admin REST API plus the client feature-evaluation endpoints consumed by SDKs
- **hosting**: Docker image (unleashorg/unleash-server) with a companion Postgres container
- `D01` Strategy writes are validated against resource limits before persistence, inside controller-demarcated transactions that also emit audit events
  - because: An update must never push a strategy past constraint or count limits, and audit must be atomic with the write (NF01, NF02, NF03)
  - rejected: Persist-then-validate or emitting audit events outside the transaction
  - accepted_loss: Validation queries run on every strategy mutation, adding latency
  - revisit_when: Strategy mutation volume makes pre-write validation a hotspot
- `D02` Enablement and strategy configuration are scoped per feature-environment, and projectId is immutable once a strategy exists
  - because: The same flag must toggle independently per environment and strategies must never drift across projects (ENV-R01, ENV-R02, ENV-R05)
  - rejected: Global per-flag on/off state shared across environments
  - accepted_loss: Every evaluation lookup joins feature, environment and strategy rows
  - revisit_when: Evaluation latency requires a denormalized read model
- `D03` Archiving is a state flag with dependency protection instead of deletion
  - because: Dependent flags and audit history must survive flag retirement; archive keeps rows queryable and revivable (FLG-R03, FLG-R04)
  - rejected: Hard delete of retired flags
  - accepted_loss: Archived flags accumulate and listings must filter them explicitly (FLG-R05)
  - revisit_when: Storage growth from archived flags justifies a purge job

## Data model
- **FeatureToggle**: name, project, description, type, archived, archivedAt, impressionData, createdAt
  - parent -> DependentFeature (one-to-many)
  - featureName -> FeatureEnvironment (one-to-many)
- **DependentFeature**: parent, child, enabled, variants
  - parent -> FeatureToggle (many-to-one)
  - child -> FeatureToggle (many-to-one)
- **Environment**: name, type, protected, enabled, sortOrder
  - environment -> FeatureEnvironment (one-to-many)
  - environment -> ActivationStrategy (one-to-many)
- **FeatureEnvironment**: featureName, environment, enabled, variants
  - featureName -> FeatureToggle (many-to-one)
  - environment -> Environment (many-to-one)
  - featureName -> ActivationStrategy (one-to-many)
  - variants -> Variant (one-to-many)
- **ProjectSettings**: project, default_stickiness
- **ActivationStrategy**: id, featureName, environment, projectId, name, title, disabled, sortOrder, parameters, constraints, segments, variants
  - featureName -> FeatureToggle (many-to-one)
  - environment -> Environment (many-to-one)
  - constraints -> Constraint (one-to-many)
  - variants -> Variant (one-to-many)
- **Constraint**: contextName, operator, values, inverted, caseInsensitive
- **Variant**: name, weight, weightType, stickiness, payload

## Contracts
- Contract `admin_api` [http] Unleash Admin UI -> flags -> strategies -> environments (F, l, a, g, s,  , b, e, l, o, n, g,  , t, o,  , e, x, a, c, t, l, y,  , o, n, e,  , p, r, o, j, e, c, t,  , w, i, t, h,  , u, n, i, q, u, e,  , n, a, m, e, s,  , -, >,  , F, L, G, -, R, 0, 1, ;,  , s, t, r, a, t, e, g, y,  , c, o, u, n, t,  , a, n, d,  , c, o, n, s, t, r, a, i, n, t,  , l, i, m, i, t, s,  , a, r, e,  , e, n, f, o, r, c, e, d,  , b, e, f, o, r, e,  , p, e, r, s, i, s, t, e, n, c, e,  , -, >,  , S, T, R, -, R, 0, 3, ,,  , S, T, R, -, R, 0, 4)
  - idempotency: Mutations are validated transactions; repeating the same request converges to the same stored state or fails validation
  - on_failure: na: synchronous http; limit violations and archived-feature errors return typed error responses
- Contract `client_features_api` [http] SDK Client -> flags -> environments (F, l, a, g, s,  , e, v, a, l, u, a, t, e,  , i, n, d, e, p, e, n, d, e, n, t, l, y,  , p, e, r,  , e, n, v, i, r, o, n, m, e, n, t,  , -, >,  , E, N, V, -, R, 0, 1, ;,  , d, i, s, a, b, l, e, d,  , s, t, r, a, t, e, g, i, e, s,  , a, r, e,  , s, k, i, p, p, e, d,  , w, i, t, h, o, u, t,  , d, e, l, e, t, i, n, g,  , c, o, n, f, i, g, u, r, a, t, i, o, n,  , -, >,  , S, T, R, -, R, 1, 2)
  - idempotency: Feature configuration reads are pure queries; SDKs cache and evaluate strategies locally
  - on_failure: na: synchronous http; unknown flags evaluate to their default/off state
- Contract `audit_event_stream` [event] flags -> Audit log (M, u, t, a, t, i, o, n, s,  , o, n,  , a, r, c, h, i, v, e, d,  , f, l, a, g, s,  , a, r, e,  , r, e, j, e, c, t, e, d,  , -, >,  , F, L, G, -, R, 0, 2, ;,  , b, a, t, c, h,  , a, r, c, h, i, v, e,  , v, a, l, i, d, a, t, e, s,  , t, h, e,  , w, h, o, l, e,  , s, e, t,  , b, e, f, o, r, e,  , m, u, t, a, t, i, n, g,  , -, >,  , F, L, G, -, R, 1, 0)
  - idempotency: Audit events are emitted transactionally with the mutation, so each committed change produces exactly one event (NF02)
  - on_failure: Event emission shares the write transaction; a failure rolls back the mutation instead of losing the audit entry

---
Gate status: OK
