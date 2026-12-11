# Spec (generated; do not edit)

**Product analytics platform that captures event streams, resolves them into persons and cohorts, evaluates feature flags, runs experiments and answers insight queries.**  (size L)

**Users:** owner: Organization owner with full control over the organization, members, billing and deletion.; admin: Organization or project administrator who manages settings, members, keys and resources.; member: Organization member who creates and edits insights, flags, cohorts and experiments within granted access.; sdk_client: Client SDK or internal service that sends events and evaluates flags through project tokens.

**Scope:** event capture pipeline: batch and single-event endpoints, person profile processing, deduplication and storage; persons: distinct_id to person resolution, identification, merging and property updates; cohorts: static and dynamic membership, calculation lifecycle and realtime eligibility; feature flags: release conditions, rollout percentages, multivariate variants, payloads and evaluation modes; experiments: variants, exposure tracking, metrics, lifecycle and statistical conclusions; insights: saved query objects (trends, funnels, retention and related types), dashboards placement and sharing; organizations: orgs, projects, environments (teams), memberships, roles and project API tokens

**Out of scope:** session replay recording and playback internals; CDP destinations, transformations and warehouse sync pipelines; billing/subscription mechanics and plan enforcement internals; frontend React UI behavior and static assets; AI products (surveys AI, notebooks AI, agents) beyond stored resources; Rust service internals beyond the behavioral contracts they expose

## events (EVT) - Event capture endpoints, batching, person profile processing, deduplication and storage pipeline.
- **Event**: uuid, team, event, distinct_id, properties, timestamp, elements_hash, person_id
- **CaptureRequest**: token, batch, distinct_id, event, properties, timestamp, sent_at
- States Event: received -> enriched -> stored | dropped
- `EVT-R01` Events are captured per project via the project API token in the request path or body.
- `EVT-R02` Capture accepts single events and batches; batches are chunked server-side to bounded sizes.
- `EVT-R03` Each event carries a UUID used for deduplication so retried sends do not double-count.
- `EVT-R04` Event timestamps may be client-supplied and skew-corrected against server receipt time.
- `EVT-R05` Special person-property events ($set, $set_once) update person profiles instead of only logging the event.
- `EVT-R06` The process_person_profile option controls whether an event creates or updates a person profile.
- `EVT-R07` Cookieless or anonymous modes record events without persisting a person profile.
- `EVT-R08` GeoIP enrichment adds location properties to events at ingestion when enabled.
- `EVT-R09` Internal $-prefixed events drive product mechanics (identify, feature flag calls, pageviews) and are treated specially.
- `EVT-R10` Events are stored in the columnar event store keyed by team and timestamp for analytics queries.
- `EVT-R11` Autocapture element chains are hashed so DOM interactions group into reusable element definitions.
- `EVT-R12` Session replay snapshot events are rejected by the analytics capture path and must go through the replay pipeline.
- `EVT-R13` Capture responses report per-event verdicts so clients can detect drops such as quota or bot filtering.
- `EVT-R14` Event retention is configurable per project and old events are purged asynchronously.
- `EVT-R15` Events sent for a deleted or inactive project token are rejected.

**Stories:**
- `EVT-UC01` [P1] SDK sends a batch of product events (EVT-R01, EVT-R02, EVT-R03)
  - Given a valid project token, when a batch of events arrives, then each event is stored with its UUID
  - Given a retried batch, when reprocessed, then duplicate UUIDs are not double-counted
- `EVT-UC02` [P1] Identify call merges anonymous activity into a person (EVT-R05, EVT-R09)
  - Given an $identify event with distinct_id and user properties, when processed, then the person profile is created or updated
- `EVT-UC03` [P2] Cookieless tracking without person profiles (EVT-R06, EVT-R07)
  - Given cookieless mode, when events arrive, then they are stored without creating person profiles
- `EVT-UC04` [P2] Client inspects capture verdicts (EVT-R13)
  - Given quota-exceeded events, when the response returns, then the client sees a drop verdict per event

## persons (PRS) - Person profiles resolved from distinct_ids, identification, merging and property lifecycle.
- **Person**: id, uuid, team, properties, is_identified, version, last_seen_at, is_deleted
- **DistinctId**: distinct_id, person_id, team
- **PersonOverride**: person_id, properties
- States Person: created -> identified -> merged | deleted
- `PRS-R01` A Person belongs to exactly one team (environment) and aggregates one or more distinct_ids.
- `PRS-R02` Each distinct_id maps to at most one person within a team at a time.
- `PRS-R03` Sending $identify with an identified distinct_id links anonymous distinct_ids to the same person.
- `PRS-R04` Person creation via REST API is forbidden; persons are created only through $identify events.
- `PRS-R05` $set updates person properties while $set_once only fills properties not already present.
- `PRS-R06` Person properties support initial-value variants ($initial_*) captured on first sight.
- `PRS-R07` Persons carry a version counter so ClickHouse sync can collapse updates deterministically.
- `PRS-R08` Deleted persons are soft-deleted: the row remains with cleared properties and bumped version.
- `PRS-R09` Re-created distinct_ids after deletion revive above the ClickHouse tombstone.
- `PRS-R10` Persons can be split when over-merged: selected distinct_ids move to new person records.
- `PRS-R11` Manual person overrides let admins pin properties that ingestion must not overwrite.
- `PRS-R12` Person last_seen_at is updated by the ingestion pipeline from the latest event timestamp.
- `PRS-R13` Persons cannot be created directly via API; all creation flows through event ingestion.
- `PRS-R14` Property deletion removes the key from the profile and propagates to the event store.
- `PRS-R15` Person queries resolve through the personhog identity service with cached lookups.

**Stories:**
- `PRS-UC01` [P1] Anonymous visitor identifies and history merges (PRS-R03, PRS-R05, PRS-R02)
  - Given anonymous distinct_id A with events, when $identify links it to user U, then both distinct_ids map to one person
  - Given $set_once email, when the person already has email, then the property is not overwritten
- `PRS-UC02` [P1] Member edits a person profile in the UI (PRS-R05, PRS-R11)
  - Given a person with properties, when a member sets a property, then the profile updates and ingestion respects overrides
- `PRS-UC03` [P2] Admin deletes a person for privacy (PRS-R08, PRS-R09)
  - Given a person to delete, when deletion runs, then properties are cleared and the tombstone blocks resurrection
- `PRS-UC04` [P2] Over-merged person is split back apart (PRS-R10)
  - Given a mega-person, when specific distinct_ids are split, then they move to new person records

## cohorts (COH) - Cohort definitions (static, behavioral, person-property) with calculation lifecycle and realtime eligibility.
- **Cohort**: id, team, name, type, kind, groups, is_static, is_calculating, version, pending_version, last_calculation, deleted, created_by
- **CohortPeople**: cohort_id, person_id, version
- States Cohort: created -> calculating -> calculated | deleted
- `COH-R01` A cohort belongs to one team and has a name plus a type: static, person_property, behavioral, realtime or analytical.
- `COH-R02` Static cohorts hold an explicit member list uploaded or computed once; they do not recalculate automatically.
- `COH-R03` Dynamic cohorts are defined by filter groups over person properties, events and other cohorts.
- `COH-R04` Behavioral filters support lifecycle conditions such as first-time, regular, stopped and restarted events.
- `COH-R05` Cohort membership is materialized in a people table versioned per calculation run.
- `COH-R06` Recalculation sets is_calculating, bumps version and updates last_calculation when finished.
- `COH-R07` Cohorts larger than 20 million persons are ineligible for realtime evaluation.
- `COH-R08` Only non-static, non-deleted realtime-typed cohorts are candidates for realtime maintenance.
- `COH-R09` Realtime cohort maintenance runs per team based on the team's realtime processing level.
- `COH-R10` Editing cohort filters schedules recalculation; the pending_version tracks the in-flight run.
- `COH-R11` Cohorts can reference other cohorts, creating nested membership dependencies.
- `COH-R12` Cohort names are searchable with case-insensitive trigram matching in pickers.
- `COH-R13` Deleting a cohort is a soft delete preserving historical references in insights and flags.
- `COH-R14` Cohort calculation runs asynchronously through scheduled jobs rather than inline with edits.
- `COH-R15` Static cohorts can be calculated once to materialize members then behave like fixed lists.

**Stories:**
- `COH-UC01` [P1] Member creates a behavioral cohort of users who signed up (COH-R01, COH-R03, COH-R04, COH-R14)
  - Given a member, when creating a cohort filtering on signed_up event, then the cohort is queued for calculation
  - Given calculation completes, when membership is queried, then matching persons appear
- `COH-UC02` [P1] Static cohort uploaded for a fixed allowlist (COH-R02, COH-R15)
  - Given a CSV of distinct_ids, when uploaded as static cohort, then membership is fixed until edited
- `COH-UC03` [P2] Realtime cohort keeps membership fresh (COH-R07, COH-R08, COH-R09)
  - Given a realtime cohort under 20M persons, when new matching events arrive, then membership updates without full recalculation
  - Given a cohort over the limit, when evaluated, then it uses batch calculation only
- `COH-UC04` [P2] Member deletes a cohort used by an experiment (COH-R13)
  - Given a cohort referenced by an experiment, when deleted, then references remain but the cohort is hidden

## feature-flags (FFL) - Feature flag definitions with release conditions, rollout bucketing, multivariate variants, payloads and evaluation modes.
- **FeatureFlag**: id, team, key, name, filters, active, archived, deleted, evaluation_runtime, bucketing_identifier, ensure_experience_continuity, has_encrypted_payloads, version
- **FlagEvaluationContext**: feature_flag, name, evaluation_tags
- States FeatureFlag: active -> disabled | archived
- `FFL-R01` A feature flag key is unique per team and soft-deleted flags keep their key reserved.
- `FFL-R02` Flag filters hold ordered release groups; each group has property conditions and a rollout percentage.
- `FFL-R03` Groups are evaluated in order and the first matching group decides the flag value.
- `FFL-R04` Property conditions can target person properties, group properties or cohort membership.
- `FFL-R05` Rollout bucketing hashes the distinct_id (or configured bucketing identifier) with SHA-1 into a stable 0-1 bucket.
- `FFL-R06` A rollout percentage of 100 matches everyone without needing a resolvable identifier.
- `FFL-R07` Multivariate flags split the rollout across variants by cumulative percentage weights.
- `FFL-R08` Variant weights below 100 leave the remainder unassigned rather than defaulting to a variant.
- `FFL-R09` Flags can carry JSON payloads returned alongside the matched variant for client configuration.
- `FFL-R10` Payloads can be encrypted at rest when the flag is marked for encrypted payloads.
- `FFL-R11` Archived flags must be disabled, enforced by a database constraint, so they never serve traffic.
- `FFL-R12` evaluation_runtime restricts where the flag may be evaluated: server, client or all.
- `FFL-R13` bucketing_identifier can switch hashing from distinct_id to device_id for anonymous consistency.
- `FFL-R14` ensure_experience_continuity stores a hash-key override so returning users keep their variant.
- `FFL-R15` Local evaluation lets SDKs evaluate flags client-side from a cached flag definition payload.

**Stories:**
- `FFL-UC01` [P1] Member rolls out a flag to 25% of users (FFL-R02, FFL-R05, FFL-R06)
  - Given a flag with one group at 25% rollout, when a user evaluates, then the bucket hash decides inclusion deterministically
  - Given the same user evaluates twice, when the flag is unchanged, then the result is identical
- `FFL-UC02` [P1] A/B test flag with two variants (FFL-R07, FFL-R08, FFL-R09)
  - Given multivariate variants control 50% and treatment 50%, when a user is bucketed, then they get a stable variant key
  - Given weights sum below 100, when the bucket falls outside, then no variant is returned
- `FFL-UC03` [P2] Member targets a flag by cohort (FFL-R04)
  - Given a group conditioned on an internal cohort, when a member of the cohort evaluates, then the group matches
- `FFL-UC04` [P2] Admin retires a finished experiment flag (FFL-R11)
  - Given an active flag, when archived, then it must first be disabled and disappears from default listings
- `FFL-UC05` [P3] SDK evaluates flags locally without network calls (FFL-R15, FFL-R12)
  - Given a cached flag payload, when the SDK evaluates locally, then it produces the same result as the server

## experiments (EXP) - Experiments linked to feature flags that measure metric impact across variants with statistical conclusions.
- **Experiment**: id, team, name, feature_flag, variants, metrics, metrics_secondary, exposure_cohort, holdout, start_date, end_date, status, conclusion, version, feature_flag_rule_id, deleted
- **ExperimentMetricResult**: experiment, metric_uuid, query_from, status
- **ExperimentTimeseriesRecalculation**: experiment, metric_uuid, fingerprint, status
- States Experiment: draft -> running -> paused | stopped
- `EXP-R01` An experiment is bound to exactly one feature flag whose variants define the experiment arms.
- `EXP-R02` Experiment status is derived: draft before start, running while active, stopped after end.
- `EXP-R03` Launching an experiment requires a snapshot of the flag rule so later flag edits cannot corrupt analysis.
- `EXP-R04` Exposure is recorded via $feature_flag_called events when users actually receive a variant.
- `EXP-R05` Primary and secondary metrics are defined as query filters evaluated over the exposure cohort.
- `EXP-R06` Metrics can be converted to saved metrics for reuse across experiments.
- `EXP-R07` Statistical analysis supports Bayesian and frequentist methods configured per organization.
- `EXP-R08` Results are recomputed by scheduled recalculation jobs tracked per metric with fingerprints.
- `EXP-R09` Experiments can exclude specific variants from statistical analysis via excluded_variants.
- `EXP-R10` An experiment can target an exposure cohort or holdout to restrict who counts as exposed.
- `EXP-R11` Conclusions are one of won, lost, inconclusive, stopped_early or invalid.
- `EXP-R12` Experiments can be paused and resumed without losing collected exposure data.
- `EXP-R13` Deleting an experiment is a soft delete; its feature flag is retained for data integrity.
- `EXP-R14` A rule-linked experiment freezes its flag configuration at launch; editing variants mid-run is blocked.
- `EXP-R15` Version field provides optimistic concurrency so stale clients cannot overwrite launches.

**Stories:**
- `EXP-UC01` [P1] Member launches an A/B test on a flag (EXP-R01, EXP-R02, EXP-R03, EXP-R04)
  - Given an experiment linked to a multivariate flag, when launched, then status becomes running and exposures start recording
  - Given users receive variants, when $feature_flag_called fires, then exposure events attribute them to variants
- `EXP-UC02` [P1] Analyst reads experiment results (EXP-R05, EXP-R07, EXP-R08)
  - Given a running experiment with a primary metric, when recalculation runs, then metric results are stored per variant
  - Given enough data, when significance is computed, then a conclusion can be drawn
- `EXP-UC03` [P2] Member pauses a running experiment (EXP-R12)
  - Given a running experiment, when paused, then new exposures stop but history is preserved
- `EXP-UC04` [P2] Admin excludes a broken variant from analysis (EXP-R09)
  - Given a variant with bad instrumentation, when excluded, then statistics ignore its exposures
- `EXP-UC05` [P3] Member deletes a draft experiment (EXP-R13)
  - Given a draft experiment, when deleted, then it is hidden but its flag remains usable

## insights (INS) - Saved insight query objects (trends, funnels, retention and related types) that render analytics on dashboards.
- **Insight**: id, team, name, derived_name, description, filters, query, query_metadata, short_id, favorited, refreshing, deleted, created_by, last_modified_at, last_modified_by
- **DashboardTile**: dashboard, insight, layouts
- `INS-R01` An insight stores its full query configuration in filters/query JSON so it can be re-run later.
- `INS-R02` Insight types include trends, funnels, retention, lifecycle, stickiness, paths and related query kinds.
- `INS-R03` Query execution happens through the HogQL query layer against the columnar event store.
- `INS-R04` Each insight gets a short_id unique per team used for sharing links.
- `INS-R05` Deleting an insight is a soft delete that also removes its subscriptions, alerts and hides dashboard tiles.
- `INS-R06` Restoring an insight does not recreate subscriptions or alerts that were independently deleted.
- `INS-R07` Insights can be favorited and ordered for personal or dashboard presentation.
- `INS-R08` last_modified_at/last_modified_by track the last material change to name, description or query.
- `INS-R09` Insights can be placed on dashboards as tiles with their own layout.
- `INS-R10` Insight results can be cached; refreshing recomputes the query on demand.
- `INS-R11` Shared insights are accessible via shared-link authentication limited to read actions.
- `INS-R12` Insight variables allow parameterizing queries without editing the saved definition.
- `INS-R13` Bulk operations on insights must respect per-object edit permissions and report skipped items.
- `INS-R14` Query filters reference events, actions, cohorts, feature flags and person properties by name.
- `INS-R15` Insight access is scoped to the project; environments share insights through their project.

**Stories:**
- `INS-UC01` [P1] Member saves a trends insight on signups (INS-R01, INS-R02, INS-R04)
  - Given a TrendsQuery over the signed_up event, when saved, then the insight persists its query config and short_id
  - Given the insight later, when opened, then it re-runs the same query
- `INS-UC02` [P1] Member places an insight on a dashboard (INS-R09, INS-R07)
  - Given a saved insight, when added to a dashboard, then a tile renders its latest result
- `INS-UC03` [P2] Member deletes an insight with subscriptions (INS-R05, INS-R06)
  - Given an insight with a subscription, when deleted, then the subscription is removed and tiles hidden
  - Given the insight restored, when viewed, then subscriptions are not resurrected
- `INS-UC04` [P3] External viewer opens a shared insight (INS-R11)
  - Given a shared link, when opened, then only read access to that insight is granted
- `INS-UC05` [P3] Member uses a variable in an insight query (INS-R12)
  - Given an insight with a date variable, when the variable changes, then the query re-evaluates without editing the insight

## organizations (ORG) - Organizations, projects, environments (teams), memberships, roles and API tokens that structure tenancy.
- **Organization**: id, name, slug, is_active, is_not_active_reason, plugins_access_level, members
- **Project**: id, organization, name, product_description
- **Environment**: id, organization, project, name, api_token, parent_team
- **OrganizationMembership**: organization, user, level, joined_at, invited_by
- **TeamMembership**: team, organization_membership, level
- **PersonalApiKey**: user, scopes, label
- States Organization: active -> inactive
- States Environment: active -> deleted
- `ORG-R01` An organization has a unique lowercase slug and can be deactivated with a recorded reason.
- `ORG-R02` Organization membership levels are member, admin and owner with owner above admin above member.
- `ORG-R03` Membership is unique per organization and user pair.
- `ORG-R04` A user cannot change their own membership level.
- `ORG-R05` Only members with sufficient level can grant owner level; admins cannot manage owners.
- `ORG-R06` Service accounts may only hold member level and belong to a single organization.
- `ORG-R07` Projects group environments; each environment (team) has its own API token for ingestion.
- `ORG-R08` API tokens are unique random strings rotated explicitly; rotation invalidates the old token.
- `ORG-R09` Environments can nest via parent_team for multi-project organization.
- `ORG-R10` Organization invites create pending memberships activated on acceptance; inviter is recorded.
- `ORG-R11` Removing a member revokes their organization and team memberships.
- `ORG-R12` Personal API keys carry explicit scopes checked per endpoint for programmatic access.
- `ORG-R13` Plugin access is tiered (none, config, install, root) controlling which integrations an org may run.
- `ORG-R14` Exactly one organization may be flagged for internal metrics.
- `ORG-R15` Organization activity logging records membership and settings changes with actor.

**Stories:**
- `ORG-UC01` [P1] Owner creates an organization and invites members (ORG-R01, ORG-R03, ORG-R10)
  - Given an owner, when creating an org, then a slugged organization exists
  - Given an invite is sent, when accepted, then membership is created with the invited level
- `ORG-UC02` [P1] Admin creates an environment and gets its token (ORG-R07, ORG-R08)
  - Given an admin, when creating an environment, then it gets a unique api_token for ingestion
  - Given token rotation, when performed, then the old token stops working
- `ORG-UC03` [P2] Member uses a scoped personal API key (ORG-R12)
  - Given a key with limited scopes, when calling a disallowed endpoint, then access is denied
- `ORG-UC04` [P2] Owner deactivates an organization (ORG-R01)
  - Given an owner, when deactivating with a reason, then members see the organization as inactive
- `ORG-UC05` [P3] Admin promotes a member to admin (ORG-R04, ORG-R05)
  - Given an admin editing another member, when setting admin level, then it succeeds
  - Given a user editing their own level, when attempted, then it is rejected

## Non-functional
- `NF01` Ingestion accepts batched events and deduplicates retries so replays do not double-count.
- `NF02` Event storage is columnar (ClickHouse) with person properties synced separately for low-latency reads.
- `NF03` Feature flag evaluation must be deterministic for the same identifier and flag version so clients stay consistent.
- `NF04` Large cohorts exceeding realtime limits fall back to batch calculation instead of blocking ingestion.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream PostHog/posthog at commit 91bf421c3992a75773e7b2a5194978f76b57fa22 on branch master.
- `A02` Coverage focuses on core analytics, flags, experiments, cohorts and tenancy; the huge products/ tree is only partially covered.
- `A03` "Team" in code means environment; the spec uses environment where the code calls it team.

## Constraints
- **team**: PostHog upstream community; MIT license
- **deadline**: na: ongoing open-source product with continuous releases
- **budget_monthly**: na: self-hosted via docker-compose or Helm; PostHog Cloud is the managed option
- **requires_postgres**: True
- **requires_clickhouse**: True
- **requires_redis**: True
- **requires_kafka**: True
- **infra_allowed**: ['docker-compose self-hosting stack (Postgres, ClickHouse, Redis, Kafka, MinIO/S3 object storage)', 'Helm chart deployment on Kubernetes', 'Celery workers for asynchronous processing', 'Django backend services plus Rust plugin-server and snapshot worker', 'single-node ClickHouse for small self-hosted deployments']
- **infra_forbidden**: ['SQLite as the primary event or metadata store', 'single-database deployment without a columnar event store', 'managed-only SaaS dependency for core ingestion']

## Technical plan
- **backend**: Django (Python) services inside a monorepo products/ tree
- **event_store**: ClickHouse columnar store for events; person properties synced to PostgreSQL
- **metadata_store**: PostgreSQL for organizations, projects, environments, flags, experiments, insights and cohorts
- **ingestion**: Kafka topics between capture endpoints and downstream consumers
- **async**: Celery workers plus a Rust plugin-server for CDP destinations
- **sdk**: client SDKs (posthog-js, posthog-python) calling capture and flag endpoints
- `D01` Store raw events and queryable person data in ClickHouse while keeping product metadata in PostgreSQL
  - because: NF02 requires a columnar event store for analytics queries; constraints.requires_clickhouse and requires_postgres sanction both databases
  - rejected: a single relational database for events and metadata
  - accepted_loss: two stores must be kept consistent via sync pipelines
  - revisit_when: ClickHouse is replaced by another columnar engine upstream
- `D02` Route captured events through Kafka topics before person, plugin and archival consumers
  - because: NF01 deduplication and constraints.requires_kafka make the broker the ingestion backbone that decouples producers from consumers
  - rejected: synchronous fan-out inside the capture request
  - accepted_loss: Kafka becomes a mandatory operational component of self-hosting
  - revisit_when: a lighter queue satisfies the same decoupling guarantees
- `D03` Resolve distinct_id to person profiles asynchronously on the event pipeline rather than at capture time
  - because: NF02 keeps capture latency low while persons, cohorts and flags consume the resolved stream
  - rejected: synchronous person resolution inside the capture endpoint
  - accepted_loss: a brief window where events exist before their person profile is updated
  - revisit_when: real-time personalization needs synchronous resolution
- `D04` Evaluate feature flags deterministically from versioned flag rules and a stable bucketing identifier
  - because: NF03 requires identical results for the same identifier and flag version across clients and server evaluations
  - rejected: random or time-dependent bucketing at evaluation time
  - accepted_loss: flag changes require a version bump to take effect consistently
  - revisit_when: gradual rollout semantics change upstream
- `D05` Fall back to batch calculation for cohorts that exceed realtime limits instead of blocking ingestion
  - because: NF04 keeps large dynamic cohorts from stalling the event pipeline
  - rejected: always computing cohort membership synchronously at query time
  - accepted_loss: very large cohorts have delayed membership freshness
  - revisit_when: streaming cohort engines remove the size threshold

## Data model
- **Organization**: id, name, slug, is_active, is_not_active_reason, plugins_access_level, members
  - organization -> Project (one-to-many)
  - organization -> Environment (one-to-many)
  - organization -> OrganizationMembership (one-to-many)
- **Project**: id, organization, name, product_description
  - organization -> Organization (many-to-one)
  - project -> Environment (one-to-many)
- **Environment**: id, organization, project, name, api_token, parent_team
  - organization -> Organization (many-to-one)
  - project -> Project (many-to-one)
  - parent_team -> Environment (many-to-one)
  - team -> Event (one-to-many)
  - team -> Person (one-to-many)
  - team -> FeatureFlag (one-to-many)
  - team -> Insight (one-to-many)
  - team -> Cohort (one-to-many)
  - team -> Experiment (one-to-many)
  - team -> TeamMembership (one-to-many)
- **OrganizationMembership**: organization, user, level, joined_at, invited_by
  - organization -> Organization (many-to-one)
  - organization_membership -> TeamMembership (one-to-many)
- **TeamMembership**: team, organization_membership, level
  - team -> Environment (many-to-one)
  - organization_membership -> OrganizationMembership (many-to-one)
- **PersonalApiKey**: user, scopes, label
  - token -> CaptureRequest (one-to-many)
- **Person**: id, uuid, team, properties, is_identified, version, last_seen_at, is_deleted
  - team -> Environment (many-to-one)
  - person_id -> DistinctId (one-to-many)
  - person_id -> PersonOverride (one-to-many)
  - person_id -> CohortPeople (one-to-many)
  - person_id -> Event (one-to-many)
- **DistinctId**: distinct_id, person_id, team
  - person_id -> Person (many-to-one)
  - team -> Environment (many-to-one)
- **PersonOverride**: person_id, properties
  - person_id -> Person (many-to-one)
- **Event**: uuid, team, event, distinct_id, properties, timestamp, elements_hash, person_id
  - team -> Environment (many-to-one)
  - person_id -> Person (many-to-one)
- **CaptureRequest**: token, batch, distinct_id, event, properties, timestamp, sent_at
  - token -> Environment (many-to-one)
- **Cohort**: id, team, name, type, kind, groups, is_static, is_calculating, version, pending_version, last_calculation, deleted, created_by
  - team -> Environment (many-to-one)
  - id -> CohortPeople (one-to-many)
- **CohortPeople**: cohort_id, person_id, version
  - cohort_id -> Cohort (many-to-one)
  - person_id -> Person (many-to-one)
- **FeatureFlag**: id, team, key, name, filters, active, archived, deleted, evaluation_runtime, bucketing_identifier, ensure_experience_continuity, has_encrypted_payloads, version
  - team -> Environment (many-to-one)
  - id -> FlagEvaluationContext (one-to-many)
  - key -> Experiment (one-to-many)
- **FlagEvaluationContext**: feature_flag, name, evaluation_tags
  - feature_flag -> FeatureFlag (many-to-one)
- **Experiment**: id, team, name, feature_flag, variants, metrics, metrics_secondary, exposure_cohort, holdout, start_date, end_date, status, conclusion, version, feature_flag_rule_id, deleted
  - team -> Environment (many-to-one)
  - feature_flag -> FeatureFlag (many-to-one)
  - exposure_cohort -> Cohort (many-to-one)
  - experiment -> ExperimentMetricResult (one-to-many)
  - experiment -> ExperimentTimeseriesRecalculation (one-to-many)
- **ExperimentMetricResult**: experiment, metric_uuid, query_from, status
  - experiment -> Experiment (many-to-one)
  - metric_uuid -> Insight (many-to-one)
- **ExperimentTimeseriesRecalculation**: experiment, metric_uuid, fingerprint, status
  - experiment -> Experiment (many-to-one)
  - metric_uuid -> Insight (many-to-one)
- **Insight**: id, team, name, derived_name, description, filters, query, query_metadata, short_id, favorited, refreshing, deleted, created_by, last_modified_at, last_modified_by
  - team -> Environment (many-to-one)
  - id -> DashboardTile (one-to-many)
- **DashboardTile**: dashboard, insight, layouts
  - insight -> Insight (many-to-one)

## Contracts
- Contract `event_capture` [http] PostHog SDK client libraries -> events (EVT-R01, EVT-R03, EVT-R06, EVT-R10)
  - idempotency: batch retries are deduplicated by event uuid per NF01
- Contract `person_resolution` [event] events -> persons -> cohorts (PRS-R01, PRS-R04, PRS-R07, EVT-R05)
  - idempotency: person-on-events processing is idempotent per event uuid and distinct_id
  - on_failure: failed person events retry through Kafka; capture is never blocked by resolution failures
- Contract `flag_evaluation` [http] PostHog SDK client libraries -> feature-flags (FFL-R01, FFL-R03, FFL-R06, FFL-R10)
  - idempotency: evaluation is deterministic per bucketing identifier and flag version per NF03
- Contract `cohort_calculation` [job] cohorts -> cohorts -> persons (COH-R02, COH-R05, COH-R08, COH-R12)
  - idempotency: recalculation is versioned; only the pending version becomes current on success
  - on_failure: failed calculations keep the previous version active and mark the cohort failed for retry
- Contract `experiment_evaluation` [job] experiments -> experiments -> insights -> events (EXP-R03, EXP-R06, EXP-R09, EXP-R13)
  - idempotency: metric results are recomputed per fingerprint; duplicate recalculations converge to the same result
  - on_failure: a failed recalculation marks the metric result status=failed and retries on the next cycle
- Contract `insight_query_api` [http] insights -> insights -> events (INS-R01, INS-R04, INS-R08, INS-R12)
  - idempotency: saved insights are re-evaluated on demand against current event data
- Contract `organization_management` [http] organizations -> organizations -> events -> feature-flags -> insights (ORG-R01, ORG-R04, ORG-R08, ORG-R12)
  - idempotency: membership and project changes are transactional; tokens are rotated without invalidating in-flight captures

---
Gate status: OK
