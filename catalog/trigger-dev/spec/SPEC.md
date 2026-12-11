# Spec (generated; do not edit)

**Open-source platform that runs user-defined background tasks through durable queued runs with retries, delays, concurrency limits, schedules and deployments.**  (size M)

**Users:** developer: Software engineer who deploys tasks and triggers runs from SDK or API; operator: Platform operator who manages projects, environments, API keys, queues and schedules; task_run: A queued unit of work executing a deployed task version in a runtime environment

**Scope:** projects and runtime environments with type-specific API keys, scopes, expiry and rotation; task deployments and registered task versions per environment; run lifecycle states, retries with exponential backoff, TTL expiry, delays and debounce; idempotent triggers with run, attempt and global scopes; named queues with per-key and total concurrency limits, overrides and pause; cron schedules with timezone, spread windows, deduplication keys and per-environment instances

**Out of scope:** task code authoring, SDK internals and build pipeline details; waitpoints, batches, sessions, streaming and checkpoint internals beyond run-level references; billing plans, quotas and entitlement enforcement beyond validation rejection; user authentication, organization membership and dashboard UI behavior; supervisor container orchestration and machine image provisioning details; observability exports, alerts and metrics dashboards

## projects (PRJ) - Projects, runtime environments and their API keys including scopes, expiry, rotation grace and quarantine.
- **Project**: id, slug, name, external_ref, organization_id, deleted_at, default_runtime, version, engine
- **RuntimeEnvironment**: id, slug, shortcode, type, api_key, paused, archived_at, maximum_concurrency_limit, concurrency_limit_burst_factor, parent_environment_id, branch_name, project_id, organization_id
- **ApiKey**: id, name, key_hash, last_four, scopes, preset_id, allowed_ip_ranges, expires_at, revoked_at, quarantined_at, quarantine_expires_at, last_used_at
- **RevokedApiKey**: id, api_key, runtime_environment_id, expires_at, quarantined_at
- States RuntimeEnvironment: active -> paused -> active | archived
- States ApiKey: active -> expired | revoked | quarantined -> expired
- `PRJ-R01` A project slug is globally unique and external_ref is unique, while deleted_at marks soft-deleted projects.
- `PRJ-R02` Each runtime environment has a type of DEVELOPMENT, STAGING, PRODUCTION or PREVIEW, and API keys are prefixed tr_dev_, tr_stg_, tr_prod_ or tr_preview_ respectively.
- `PRJ-R03` Only the SHA-256 hash of an API key is stored; the plaintext is returned once at creation and only last_four is kept for display.
- `PRJ-R04` Additional API keys carry an sk_ discriminator after the environment prefix while the root key does not.
- `PRJ-R05` An API key with empty allowed_ip_ranges may be used from any IP; a non-empty list restricts it to those CIDR ranges.
- `PRJ-R06` An API key past expires_at or with revoked_at set is rejected for authentication.
- `PRJ-R07` A quarantined API key may only trigger tasks and stops working entirely at quarantine_expires_at.
- `PRJ-R08` Rotating a root API key keeps the previous key valid through a grace window recorded as a RevokedApiKey row with an expires_at.
- `PRJ-R09` Regenerating the root key ends the grace period of every earlier rotated key for that environment.
- `PRJ-R10` An environment with archived_at set rejects API calls, and schedules cannot be added or edited for an archived environment.
- `PRJ-R11` Pausing an environment or a queue leaves it visible; only archiving a queue hides it from the dashboard queue list.
- `PRJ-R12` Each environment has a maximum_concurrency_limit defaulting to 5 with a burst factor of 2, bounding all runs the environment executes.
- `PRJ-R13` A branchable environment may have child preview environments identified by branch_name, with one staging or preview root per project and type.
- `PRJ-R14` A project and environment pair has a unique shortcode used as the memorable environment code.

**Stories:**
- `PRJ-UC01` [P1] Operator creates an API key for a production environment and uses it to call the API (PRJ-R02, PRJ-R03, PRJ-R04, PRJ-R06)
  - Given a production environment, when the operator creates an additional API key, then the returned key starts with tr_prod_sk_ and only its hash is stored
  - Given a stored API key, when the same key is presented again, then authentication succeeds while the row has no revoked_at and no past expires_at
  - Given an API key past its expires_at, when a request presents it, then authentication is rejected
- `PRJ-UC02` [P1] Operator rotates the environment root API key without breaking in-flight integrations (PRJ-R08, PRJ-R09)
  - Given a valid root key, when the operator regenerates it without immediate revocation, then the old key keeps working until the grace window expires
  - Given a grace-ended key, when a request presents it after the window, then authentication is rejected
- `PRJ-UC03` [P2] Security response quarantines a leaked API key (PRJ-R07)
  - Given a leaked key marked quarantined, when a request tries to read runs, then it is refused while a task trigger is still accepted
  - Given the same quarantined key after quarantine_expires_at, when any request presents it, then authentication fails
- `PRJ-UC04` [P2] Operator restricts an API key to known office IP ranges (PRJ-R05)
  - Given a key with allowed_ip_ranges set, when a request arrives from an unlisted CIDR, then authentication is rejected
  - Given a key with empty allowed_ip_ranges, when a request arrives from any IP, then the IP check passes
- `PRJ-UC05` [P3] Operator pauses production to stop new work during an incident (PRJ-R10, PRJ-R11, PRJ-R12)
  - Given a paused environment, when a developer triggers a run, then the run is not executed until the pause lifts
  - Given an archived environment, when an API call targets it, then the call fails

## runs (RUN) - Task run lifecycle, trigger options, idempotency, retries, TTL expiry, delays and debounce.
- **TaskRun**: id, friendly_id, number, status, status_reason, task_identifier, payload, queue, worker_queue, concurrency_key, gates, delay_until, queued_at, ttl, expired_at, max_attempts, locked_retry_config, idempotency_key, idempotency_key_expires_at, debounce, run_tags, priority_ms, attempt_number, parent_task_run_id, batch_id, runtime_environment_id, project_id, created_at, started_at, executed_at, completed_at, is_test
- **TaskRunAttempt**: id, task_run_id, attempt_number, status, error
- **BatchTaskRun**: id, friendly_id, status, sealed, expected_count, completed_count, run_ids
- States TaskRun: pending -> paused -> pending
- States BatchTaskRun: pending -> processing -> completed | partial_failed | aborted
- `RUN-R01` A run starts in DELAYED when a delay option is given, otherwise PENDING, and only a PENDING run that is not locked can expire via TTL.
- `RUN-R02` An idempotency key is unique per runtime environment, task identifier and key, and may be at most 2048 characters.
- `RUN-R03` A repeated trigger with the same live idempotency key returns the existing run instead of creating a new one, unless the stored run's status requires the key to be cleared.
- `RUN-R04` An idempotency key expires at idempotency_key_expires_at, defaulting to 30 days after trigger unless idempotencyKeyTTL says otherwise.
- `RUN-R05` A run whose previous idempotent run is in a key-clearing status such as EXPIRED or FAILED gets a fresh run with the key cleared from the old run.
- `RUN-R06` Idempotency key scopes are run, attempt and global, where run and attempt scopes embed parent context in the hashed key.
- `RUN-R07` A run may carry at most 10 tags, each at most 128 characters.
- `RUN-R08` A run's max_attempts, when unset, is resolved from the task's retry config at dequeue time, and attempts beyond a global ceiling of 250 always fail the run.
- `RUN-R09` Retriable failures retry with exponential backoff defaulting to factor 2, min timeout 1s, max timeout 60s and jitter, until maxAttempts is exhausted.
- `RUN-R10` Errors classified as non-retriable, including cancellation, configuration errors, heartbeat timeouts, OOM kills without a configured retry machine, disk exhaustion and payload-too-large, fail the run immediately.
- `RUN-R11` An out-of-memory failure retries on the machine named in the retry config's outOfMemory.machine when one is configured and different from the current machine.
- `RUN-R12` A run whose TTL duration elapses while still PENDING transitions to EXPIRED with an error naming the TTL, completes any associated waitpoint as an error and removes the run from its queue.
- `RUN-R13` A debounce key maps to at most one delayed run per environment and task; a new trigger with the same key pushes the existing run's delay_until later instead of creating a run.
- `RUN-R14` Debounce accepts leading or trailing mode, supports an optional maxDelay ceiling, and trailing mode can update the existing run's payload, metadata, tags and retry settings.
- `RUN-R15` Trigger options accept a delay as a duration string or date, a priority as a millisecond offset into the queue, up to 3 concurrency gates and up to 2 named concurrency limits.

**Stories:**
- `RUN-UC01` [P1] Developer triggers a task run with a payload and idempotency key (RUN-R02, RUN-R03, RUN-R07)
  - Given a task and a unique idempotency key, when the developer triggers it, then a new run is created and queued
  - Given a live run already holding the same idempotency key, when the developer retries the trigger, then the existing run is returned and no duplicate is created
  - Given 11 tags on a trigger, when the request is validated, then it is rejected
- `RUN-UC02` [P1] Platform retries a failed run with backoff until attempts run out (RUN-R08, RUN-R09, RUN-R10)
  - Given a run that failed with a retriable error and attempts remaining, when the attempt completes, then the run returns to pending with a computed retry delay
  - Given a run at its max_attempts, when another attempt fails retriably, then the run fails permanently
  - Given a run cancelled by the user, when the cancellation error arrives, then the run is canceled rather than retried
- `RUN-UC03` [P1] Platform expires a queued run whose TTL elapsed (RUN-R01, RUN-R12)
  - Given a PENDING unlocked run past its TTL, when the expiry job runs, then the run becomes EXPIRED with a TTL error and leaves the queue
  - Given an EXECUTING run past its TTL, when the expiry job runs, then the run is left untouched
- `RUN-UC04` [P2] Developer debounces rapid triggers of the same key (RUN-R13, RUN-R14)
  - Given a debounced run still delayed, when a new trigger with the same key arrives, then the existing run's delay is pushed later and no new run is created
  - Given a debounce with maxDelay, when continuous triggers keep arriving, then the run executes once the ceiling is reached
- `RUN-UC05` [P2] Developer schedules a run for later with a delay (RUN-R01, RUN-R15)
  - Given a trigger with delay 1h, when the run is created, then its status is DELAYED until the delay elapses
  - Given a trigger with 4 named concurrency limits, when the request is validated, then it is rejected for exceeding the maximum of 2
- `RUN-UC06` [P3] Platform recovers a run after a worker OOM kill (RUN-R10, RUN-R11)
  - Given an OOM failure and a retry config naming a larger machine, when the attempt fails, then the next attempt runs on that machine
  - Given an OOM failure with no retry machine configured, when the attempt fails, then the run fails permanently

## queues (QUE) - Named and virtual task queues with per-key and total concurrency limits, overrides and pause/archive controls.
- **TaskQueue**: id, friendly_id, name, type, role, version, concurrency_version, concurrency_limit, concurrency_limit_base, concurrency_limit_override_percent, total_concurrency_limit, total_concurrency_limit_base, rate_limit, paused, archived_at, project_id, runtime_environment_id
- States TaskQueue: active -> paused -> active | archived
- `QUE-R01` A queue name is unique per runtime environment, and queues are either VIRTUAL or NAMED.
- `QUE-R02` Rows with role LIMIT back named concurrency limits and are excluded from every queue-facing surface.
- `QUE-R03` concurrency_limit caps concurrent runs per concurrencyKey value while total_concurrency_limit caps the sum across all key values of the queue.
- `QUE-R04` A concurrency limit override may be expressed as a percentage of the environment limit, and the absolute limit is materialized from it.
- `QUE-R05` No queue concurrency value, per-key or total, may exceed the environment's maximum_concurrency_limit.
- `QUE-R06` Pausing a queue also applies to named concurrency limits and unarchives the queue so it stays visible; archiving is display-only and never read on trigger or dequeue paths.
- `QUE-R07` A run's concurrency_key accepts strings or numbers which are coerced to string before storage.
- `QUE-R08` A run may declare up to 3 gates, each naming another queue whose concurrency slot it must also hold while executing.
- `QUE-R09` Named concurrency limit names are 1-122 characters of letters, numbers, underscores and hyphens, and a concurrencyKey map requires a default entry.
- `QUE-R10` A queue may carry a rate_limit configuration that throttles how often runs are dequeued from it.
- `QUE-R11` Overriding a concurrency limit records who overrode it and the base value it reverts to on reset; API overrides leave the actor null.

**Stories:**
- `QUE-UC01` [P1] Developer triggers runs into a named queue with a concurrency key (QUE-R01, QUE-R03, QUE-R07)
  - Given a named queue with a per-key limit of 1, when two runs with the same concurrency key are triggered, then only one executes at a time
  - Given a run with a numeric concurrency key, when it is stored, then the key is persisted as a string
- `QUE-UC02` [P1] Operator caps a hot queue during an incident (QUE-R04, QUE-R05, QUE-R06)
  - Given a queue limit overridden to a percentage of the environment limit, when the override is saved, then the absolute limit is materialized and the percentage kept as source of truth
  - Given a value above the environment maximum, when the operator saves it, then validation rejects it
  - Given a paused queue, when the dashboard lists queues, then the queue remains visible but paused
- `QUE-UC03` [P2] Developer makes a run hold slots in additional queues (QUE-R08, QUE-R09)
  - Given a run declaring one gate on another queue, when the run executes, then it holds a concurrency slot in both queues
  - Given a trigger with 4 gates, when the request is validated, then it is rejected for exceeding the maximum of 3
- `QUE-UC04` [P3] Operator restores declared limits after an incident (QUE-R11)
  - Given a queue with an active override, when the operator resets it, then the limit returns to its recorded base value
  - Given an override created via the API, when inspected, then the overriding actor is null

## schedules (SCH) - Cron task schedules with IANA timezones, spread windows, deduplication keys and per-environment instances.
- **TaskSchedule**: id, friendly_id, type, task_identifier, deduplication_key, user_provided_deduplication_key, generator_expression, timezone, window_duration_seconds, window_percentage, default_window_duration_seconds, minimum_window_duration_seconds, external_id, active, project_id
- **TaskScheduleInstance**: id, task_schedule_id, environment_id, project_id, schedule_phase, active
- States TaskSchedule: active -> inactive
- States TaskScheduleInstance: active -> inactive
- `SCH-R01` A schedule's cron expression must parse as a valid cron pattern and its timezone must be a valid IANA timezone, defaulting to UTC.
- `SCH-R02` A schedule can only target a task that exists in the project and whose trigger source is SCHEDULED.
- `SCH-R03` A schedule's deduplication key is unique per project; when the caller omits it a generated key is used, and an existing schedule with the same key is updated instead of duplicated.
- `SCH-R04` A declaratively defined schedule cannot be updated through the imperative schedule API.
- `SCH-R05` Each schedule links to environments through instances, and a schedule can be attached to each environment at most once.
- `SCH-R06` When a schedule's environments change, instances are created for added environments, deleted for removed ones, and re-registered only when the schedule definition changed.
- `SCH-R07` An inactive schedule or inactive instance never triggers a run.
- `SCH-R08` A schedule on a DEVELOPMENT environment triggers only while that environment has an active dev session; disconnected dev environments skip the fire.
- `SCH-R09` A schedule on an archived environment is skipped at fire time.
- `SCH-R10` A schedule window spreads each nominal cron time by either a duration in seconds or a percentage, and an absolute window is capped at the next nominal interval.
- `SCH-R11` Each instance derives a deterministic schedule phase from the environment id and deduplication key, persisted once and reused for spread calculation.
- `SCH-R12` When a schedule fires, the run payload carries the exact schedule time, the previous fire time, the timezone, the external id and the next upcoming fire times.
- `SCH-R13` Creating schedules is bounded by a per-organization schedules quota checked before insert.
- `SCH-R14` Schedules of type DECLARATIVE are defined on the task's cron property while IMPERATIVE schedules are created or updated through the SDK or dashboard.

**Stories:**
- `SCH-UC01` [P1] Developer creates an imperative schedule for a scheduled task (SCH-R01, SCH-R02, SCH-R03, SCH-R05)
  - Given a scheduled task and a valid cron with timezone, when the developer creates a schedule, then a schedule record and one instance per chosen environment exist
  - Given a task that is not SCHEDULED, when a schedule targets it, then creation is rejected
  - Given a schedule with a deduplication key that already exists, when the developer creates it again, then the existing schedule is updated
- `SCH-UC02` [P1] Platform fires a schedule at its cron time in each environment (SCH-R07, SCH-R08, SCH-R12)
  - Given an active schedule instance on production, when the cron time arrives, then a run is triggered with timestamp, lastTimestamp, timezone and upcoming times
  - Given an inactive schedule, when its cron time arrives, then no run is triggered
  - Given a dev environment with no connected session, when the cron time arrives, then the fire is skipped
- `SCH-UC03` [P2] Developer spreads a high-frequency schedule across a window (SCH-R10, SCH-R11)
  - Given a schedule with a percentage window, when each nominal time is computed, then the effective time lands deterministically inside the window using the instance's phase
  - Given a window larger than the interval between cron fires, when the schedule is evaluated, then the window is capped at the next nominal interval
- `SCH-UC04` [P2] Developer retargets a schedule to different environments (SCH-R06, SCH-R04)
  - Given a schedule bound to dev and staging, when the developer updates it to production only, then the dev and staging instances are deleted and a production instance is created
  - Given a declarative schedule, when the developer tries to update it via the API, then the update is rejected
- `SCH-UC05` [P3] Platform reports the next run for a schedule (SCH-R12)
  - Given a schedule with cron and timezone, when the schedule is read back, then nextRun and nextRunEffectiveAt reflect the window-adjusted occurrence

## deployments (DEP) - Worker deployments that publish task versions per environment, promotions, skew protection and pending-version parking.
- **WorkerDeployment**: id, friendly_id, short_code, version, content_hash, status, type, project_id, environment_id, worker_id, image_reference, index_object_key, index_sha256, runtime, cli_version, commit_sha, external_id, initiated_by_credential, started_at, installed_at, built_at, deployed_at, failed_at, canceled_at
- **WorkerDeploymentMachine**: id, deployment_id, machine_id, image_reference, template_key
- **WorkerDeploymentPromotion**: id, label, deployment_id, environment_id
- **BackgroundWorkerTask**: id, slug, worker_id, project_id, runtime_environment_id, retry_config, queue_config, machine_config, gates, max_duration_in_seconds, ttl, trigger_source, payload_schema
- States WorkerDeployment: pending -> installing -> building -> deploying -> deployed | failed | canceled | timed_out
- `DEP-R01` A deployment version is unique per environment and a deployment is identified by a friendly id plus a short code unique per project.
- `DEP-R02` A deployment progresses through pending, installing, building, deploying and deployed, and can end failed, canceled or timed out.
- `DEP-R03` Only a deployed deployment whose index snapshot is stored can serve task definitions; the snapshot carries a sha256 and format version.
- `DEP-R04` Each named machine a deployment builds gets its own image reference pinned by digest and a template key once built.
- `DEP-R05` Promotion labels such as current are unique per environment, so only one deployment holds a given label at a time.
- `DEP-R06` A run triggered for a task version that has not been deployed parks in PENDING_VERSION instead of failing, and executes once the deployment lands.
- `DEP-R07` A trigger may pin an external deployment id or lock to a version; an id naming a deployment that has not landed yet parks the run rather than failing it.
- `DEP-R08` Each environment keeps skew protection thresholds per environment and per task; a session on a version before its threshold moves to the current deployment on next use.
- `DEP-R09` Task retry, queue, machine and gate defaults declared at deploy time are locked onto the run at dequeue, not resolved again at trigger time.
- `DEP-R10` Only tasks whose trigger source is SCHEDULED can back schedules, and each registered task is unique per worker and slug.
- `DEP-R11` A deployment records which credential kind initiated it, including root API key, scoped API key, personal access token, organization token or trusted publishing.
- `DEP-R12` A newer GitHub-triggered build can supersede a deployment still queued, marking it with superseded_by.

**Stories:**
- `DEP-UC01` [P1] Developer deploys a new task version to production (DEP-R01, DEP-R02, DEP-R03)
  - Given a valid build, when the deployment completes, then its status is DEPLOYED and its task index is stored with a content hash
  - Given two deployments with the same version in one environment, when the second is created, then the uniqueness constraint rejects it
- `DEP-UC02` [P1] Platform serves runs from the promoted deployment (DEP-R05, DEP-R06, DEP-R07)
  - Given a new deployment not yet promoted, when a run triggers without a version pin, then the run stays PENDING_VERSION until promotion
  - Given a trigger naming an external deployment id that has not landed, when the run is created, then it parks instead of failing
  - Given a promoted deployment, when runs trigger, then they execute the promoted version's task definitions
- `DEP-UC03` [P2] Operator promotes and rolls back deployments per environment (DEP-R05, DEP-R08)
  - Given two deployed versions, when the operator promotes one as current, then the other loses the current label for that environment
  - Given skew protection thresholds set, when a warm session resumes on an old version, then it migrates to the current deployment on next use
- `DEP-UC04` [P2] CI pipeline deploys via trusted publishing (DEP-R11, DEP-R12)
  - Given a deployment initiated by trusted publishing, when it is recorded, then the credential kind is stored on the deployment
  - Given a queued GitHub deployment superseded by a newer commit, when the newer build arrives, then the older deployment records its superseding id
- `DEP-UC05` [P3] Scheduled tasks fire from their registered definitions (DEP-R09, DEP-R10)
  - Given a task deployed with retry and queue config, when a run dequeues, then those defaults are locked onto the run
  - Given a task that is not SCHEDULED, when a schedule targets it, then schedule creation is rejected

## Non-functional
- `NF01` Only SHA-256 hashes of API keys are stored; plaintext keys are shown once at creation and never recoverable.
- `NF02` Every resource is scoped by organization and runtime environment, and queue and run uniqueness constraints are per environment.
- `NF03` Run status transitions are persisted transactionally with execution snapshots so retries and resumes never lose state.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream triggerdotdev/trigger.dev at commit 8dda1708b52e35888c244eb0cc536c9f4a374b1c on the main branch.
- `A02` Coverage targets the v3 platform API and Run Engine 2.0; the retired v3 engine (RunEngineVersion V1) is treated as removed.
- `A03` Cloud-only plan limits and billing entitlements are recorded where they gate behavior, but pricing is out of scope.

## Constraints
- **team**: na: open-source project maintained by Trigger.dev Inc. and community contributors
- **deadline**: na: continuous upstream releases; no fixed deadline
- **budget_monthly**: na: self-hosted open-source platform; budget depends on the chosen deployment
- **infra_allowed**: ['PostgreSQL for platform state via Prisma', 'Redis for the run queue and coordination', 'ClickHouse for run analytics', 'S3-compatible object storage such as MinIO for payloads and deployment index snapshots', 'Docker or Kubernetes worker runtime managed by the supervisor app', 'Electric sync service as an optional component']
- **infra_forbidden**: ['kafka', 'service mesh']

## Technical plan
- **language**: TypeScript pnpm + Turborepo monorepo
- **api**: Remix 2 webapp (apps/webapp) exposing the REST API and dashboard
- **database**: PostgreSQL via Prisma (internal-packages/database)
- **queue**: Redis-backed run queue consumed by Run Engine 2.0 (@internal/run-engine)
- **analytics**: ClickHouse for run analytics
- **storage**: S3-compatible object storage (MinIO) for payloads and deployment index snapshots
- **workers**: supervisor app launching task containers on Docker or Kubernetes
- **scheduling**: durable cron schedule-engine with deterministic phase spread
- `D01` Run Engine 2.0 keeps run state transitions transactional in PostgreSQL with Redis as the dispatch queue
  - because: NF03 requires persisted status transitions so retries and resumes never lose state; Redis provides low-latency dequeue
  - rejected: the retired v1 engine (MarXS queue + Graphile worker)
  - accepted_loss: two stores whose consistency must be managed
  - revisit_when: a Postgres-only queue proves sufficient at scale
- `D02` Task code executes in supervisor-managed containers, Docker by default with Kubernetes for scale-out
  - because: constraints.infra_allowed permits a Docker or Kubernetes worker runtime and untrusted user code needs isolation
  - rejected: in-process task execution inside the webapp
  - accepted_loss: container orchestration complexity for self-hosters
  - revisit_when: upstream matures a simpler worker runtime
- `D03` API keys are stored as SHA-256 hashes only
  - because: NF01: plaintext is shown once at creation and never recoverable
  - rejected: reversible encryption of stored keys
  - accepted_loss: no key recovery; rotation is the only remedy
  - revisit_when: never
- `D04` Schedules are durable rows fired by a schedule engine with deterministic phase spread
  - because: cron fires must survive restarts and spread load across the window (SCH-R10, SCH-R11)
  - rejected: in-memory timers per schedule
  - accepted_loss: an extra table and engine to operate
  - revisit_when: never

## Data model
- **WorkerDeployment**: id, friendly_id, short_code, version, content_hash, status, type, project_id, environment_id, worker_id, image_reference, index_object_key, index_sha256, runtime, cli_version, commit_sha, external_id, initiated_by_credential, started_at, installed_at, built_at, deployed_at, failed_at, canceled_at
  - project_id -> Project (many-to-one)
  - environment_id -> RuntimeEnvironment (many-to-one)
- **WorkerDeploymentMachine**: id, deployment_id, machine_id, image_reference, template_key
  - deployment_id -> WorkerDeployment (many-to-one)
- **WorkerDeploymentPromotion**: id, label, deployment_id, environment_id
  - deployment_id -> WorkerDeployment (many-to-one)
  - environment_id -> RuntimeEnvironment (many-to-one)
- **BackgroundWorkerTask**: id, slug, worker_id, project_id, runtime_environment_id, retry_config, queue_config, machine_config, gates, max_duration_in_seconds, ttl, trigger_source, payload_schema
  - project_id -> Project (many-to-one)
  - runtime_environment_id -> RuntimeEnvironment (many-to-one)
- **Project**: id, slug, name, external_ref, organization_id, deleted_at, default_runtime, version, engine
- **RuntimeEnvironment**: id, slug, shortcode, type, api_key, paused, archived_at, maximum_concurrency_limit, concurrency_limit_burst_factor, parent_environment_id, branch_name, project_id, organization_id
  - project_id -> Project (many-to-one)
  - parent_environment_id -> RuntimeEnvironment (many-to-one)
- **ApiKey**: id, name, key_hash, last_four, scopes, preset_id, allowed_ip_ranges, expires_at, revoked_at, quarantined_at, quarantine_expires_at, last_used_at
- **RevokedApiKey**: id, api_key, runtime_environment_id, expires_at, quarantined_at
  - api_key -> ApiKey (many-to-one)
  - runtime_environment_id -> RuntimeEnvironment (many-to-one)
- **TaskQueue**: id, friendly_id, name, type, role, version, concurrency_version, concurrency_limit, concurrency_limit_base, concurrency_limit_override_percent, total_concurrency_limit, total_concurrency_limit_base, rate_limit, paused, archived_at, project_id, runtime_environment_id
  - project_id -> Project (many-to-one)
  - runtime_environment_id -> RuntimeEnvironment (many-to-one)
- **TaskRun**: id, friendly_id, number, status, status_reason, task_identifier, payload, queue, worker_queue, concurrency_key, gates, delay_until, queued_at, ttl, expired_at, max_attempts, locked_retry_config, idempotency_key, idempotency_key_expires_at, debounce, run_tags, priority_ms, attempt_number, parent_task_run_id, batch_id, runtime_environment_id, project_id, created_at, started_at, executed_at, completed_at, is_test
  - project_id -> Project (many-to-one)
  - runtime_environment_id -> RuntimeEnvironment (many-to-one)
  - batch_id -> BatchTaskRun (many-to-one)
  - parent_task_run_id -> TaskRun (many-to-one)
- **TaskRunAttempt**: id, task_run_id, attempt_number, status, error
  - task_run_id -> TaskRun (many-to-one)
- **BatchTaskRun**: id, friendly_id, status, sealed, expected_count, completed_count, run_ids
  - run_ids -> TaskRun (many-to-many)
- **TaskSchedule**: id, friendly_id, type, task_identifier, deduplication_key, user_provided_deduplication_key, generator_expression, timezone, window_duration_seconds, window_percentage, default_window_duration_seconds, minimum_window_duration_seconds, external_id, active, project_id
  - project_id -> Project (many-to-one)
- **TaskScheduleInstance**: id, task_schedule_id, environment_id, project_id, schedule_phase, active
  - task_schedule_id -> TaskSchedule (many-to-one)
  - project_id -> Project (many-to-one)
  - environment_id -> RuntimeEnvironment (many-to-one)

## Contracts
- Contract `run_trigger` [http] sdk-clients -> runs (R, U, N, -, R, 0, 1, ,,  , R, U, N, -, R, 0, 2, ,,  , R, U, N, -, R, 0, 3, ,,  , R, U, N, -, R, 0, 6)
  - idempotency: idempotency key unique per environment, task and key returns the existing run (RUN-R02, RUN-R03)
- Contract `run_dispatch` [queue] runs -> queues (R, U, N, -, R, 0, 8, ,,  , R, U, N, -, R, 0, 9, ,,  , R, U, N, -, R, 1, 0, ,,  , R, U, N, -, R, 1, 5, ,,  , Q, U, E, -, R, 0, 3, ,,  , Q, U, E, -, R, 0, 8)
  - idempotency: dequeue locks the run and records one TaskRunAttempt per try (RUN-R08)
  - on_failure: retriable errors retry with exponential backoff until maxAttempts; non-retriable errors fail fast (RUN-R09, RUN-R10)
- Contract `schedule_fire` [job] schedules -> runs (S, C, H, -, R, 0, 1, ,,  , S, C, H, -, R, 0, 2, ,,  , S, C, H, -, R, 0, 3, ,,  , S, C, H, -, R, 1, 1, ,,  , S, C, H, -, R, 1, 2)
  - idempotency: deterministic schedule phase plus deduplication key prevent duplicate fires (SCH-R03, SCH-R11)
  - on_failure: inactive schedules or instances and archived environments skip the fire (SCH-R07, SCH-R08, SCH-R09)
- Contract `deployment_register` [http] cli-clients -> deployments (D, E, P, -, R, 0, 1, ,,  , D, E, P, -, R, 0, 2, ,,  , D, E, P, -, R, 0, 3, ,,  , D, E, P, -, R, 0, 5)
  - idempotency: deployment version unique per environment; index snapshot deduplicated by sha256 (DEP-R01, DEP-R03)
- Contract `api_key_auth` [http] api-clients -> projects (P, R, J, -, R, 0, 2, ,,  , P, R, J, -, R, 0, 3, ,,  , P, R, J, -, R, 0, 6, ,,  , P, R, J, -, R, 0, 7, ,,  , P, R, J, -, R, 0, 8)
  - idempotency: every request re-validates key hash, expiry, revocation, quarantine and IP ranges (PRJ-R03, PRJ-R05, PRJ-R06, PRJ-R07)
- Contract `task_execution` [job] deployments -> task-workers (D, E, P, -, R, 0, 9, ,,  , R, U, N, -, R, 0, 8, ,,  , R, U, N, -, R, 1, 1, ,,  , R, U, N, -, R, 1, 2)
  - idempotency: deploy-time retry, queue and machine defaults are locked onto the run at dequeue (DEP-R09)
  - on_failure: OOM failures retry on the configured machine; TTL expiry marks the run EXPIRED (RUN-R11, RUN-R12)

---
Gate status: OK
