# Spec (generated; do not edit)

**Hatchet is a self-hosted orchestration engine for background tasks, AI agents and durable workflows, using PostgreSQL as its durability and observability layer.**  (size L)

**Users:** workflow_developer: Author of workflow definitions, tasks, triggers and policies registered through SDKs or the REST API; worker: Client process that registers with slots and labels, receives task assignments and executes workflow code; tenant_member: Human user of a tenant who can trigger, inspect and manage runs within their role; tenant_admin: Member with admin role who manages members, invites, API tokens and tenant settings; tenant_owner: Member with owner role who can also promote other owners and update entitlements; tenant_viewer: Member with viewer role who can only read runs, metrics and workers; tenant_api_token: Non-human credential issued to a tenant that authorizes gRPC and REST calls by capability; unverified_user: Registered user who has not verified email and is capped to profile reads and logout; cluster_operator: Operator who runs the engine, API and scheduler services and monitors the deployment

**Scope:** workflow run and task run lifecycle with statuses; retries; timeouts and DAG dependencies; concurrency chains and rate limits; event/webhook/cron/scheduled triggers with CEL filters and conditions; worker registration with slots; labels; stickiness and reassignment; tenants with roles; invites and capability-scoped API tokens

**Out of scope:** SDK client internals for Python/TypeScript/Go/Ruby; frontend UI screens; sandbox execution internals; operator service internals; OLAP analytics pipelines; payload consolidation storage details; Hatchet Cloud billing

## runs (RUN) - Workflow and task run lifecycle, DAG scheduling, retries with backoff, cancellation, replay, idempotency and child workflows in Hatchet.
- **WorkflowRun**: external_id, workflow_name, status, priority, input, additional_metadata, parent_run_id, child_index, child_key, idempotency_key
- **TaskRun**: external_id, readable_id, workflow_run_id, status, retry_count, error, output, parents, worker_id
- **WorkflowVersion**: name, version, tasks, event_triggers, cron_triggers, on_failure_task, concurrency, idempotency, requires_auth
- States WorkflowRun: queued -> running -> completed | failed | cancelled
- States TaskRun: queued -> running -> completed | failed | cancelled | evicted
- `RUN-R01` A workflow run and each of its task runs have statuses QUEUED, RUNNING, COMPLETED, FAILED, CANCELLED or EVICTED, and terminal states are COMPLETED, FAILED and CANCELLED.
- `RUN-R02` A workflow run's status is derived from its task runs; a single uniform status wins, any FAILED makes the run failed, otherwise any QUEUED/RUNNING/EVICTED makes it running, and any CANCELLED makes it cancelled.
- `RUN-R03` EVICTED means the task was lost by its worker and is still treated as RUNNING by clients and status derivation until it is retried or re-failed.
- `RUN-R04` Each task declares an execution timeout that terminates a run longer than the limit and a schedule timeout that fails a task that could not be assigned in time.
- `RUN-R05` A task retries on failure a configurable number of times with an exponential backoff factor and a maximum backoff in seconds.
- `RUN-R06` A task that exceeds its maximum reassignment count fails with a maximum-reassignment error instead of being reassigned again.
- `RUN-R07` Task parents form a DAG; a task becomes schedulable only after all its parent tasks complete successfully.
- `RUN-R08` A workflow may declare an on-failure task that runs when the workflow run fails.
- `RUN-R09` A child workflow run is deduplicated by parent run id, parent task run id and child index or child key, so repeated triggers of the same child reuse the existing run.
- `RUN-R10` Runs can be cancelled or replayed by external id or by filters on status, time range, workflow id and additional metadata.
- `RUN-R11` Workflow idempotency uses a CEL expression evaluated per trigger; the TTL method expires keys by time while the STATUS method keeps the key while the existing run is active, with a maximum lifetime as fallback.
- `RUN-R12` An idempotent trigger that collides with an existing run reports the collision and returns the existing run's external id instead of starting a duplicate.
- `RUN-R13` A workflow may require an engine-attached auth context so that only triggers carrying a valid context can start it.
- `RUN-R14` Every task run consumes a configurable priority; trigger-level and workflow-level priority defaults propagate to all tasks of the run.

**Stories:**
- `RUN-UC01` [P1] Developer triggers a workflow run and workers execute its task DAG to completion (RUN-R01, RUN-R02, RUN-R07)
  - Given a registered workflow version with tasks, when the workflow is triggered, then a run is created in QUEUED/RUNNING and root tasks become schedulable
  - Given all task runs of a run complete, when status is derived, then the run status becomes COMPLETED
  - Given one task run fails permanently, when status is derived, then the run status becomes FAILED
- `RUN-UC02` [P1] Developer configures retries so transient failures recover automatically (RUN-R04, RUN-R05)
  - Given a task fails with retries left, when the failure is reported, then a new attempt is scheduled with exponential backoff capped by the maximum
  - Given a task runs longer than its execution timeout, when the timeout expires, then the attempt fails and retry or termination applies
- `RUN-UC03` [P2] Operator cancels or replays runs by id or by filter (RUN-R10)
  - Given several runs in a status range, when cancel is called with a filter, then matching runs transition to CANCELLED
  - Given a completed run, when replay is called with its external id, then the run is re-executed
- `RUN-UC04` [P2] Developer uses idempotency to safely retry triggers (RUN-R11, RUN-R12)
  - Given a workflow with an idempotency expression, when two triggers produce the same key, then the second reports a collision and returns the existing run id
  - Given a TTL-method key older than its TTL, when triggered again, then a new run starts
- `RUN-UC05` [P3] Workflow spawns child workflows that deduplicate safely (RUN-R09)
  - Given a parent task triggers a child twice with the same index, when the second trigger arrives, then the existing child run is returned instead of a duplicate

## limits (LIM) - Concurrency chains and strategies, rate limits, worker slots and scheduling-timeout cancellations that control how many tasks run at once.
- **ConcurrencyStrategy**: expression, max_runs, limit_strategy, name, is_tenant_scoped, max_runs_expression, slots, workflow_run_id
- **RateLimit**: key, units, key_expr, units_expr, duration
- **WorkerSlotConfig**: slot_type, count
- States ConcurrencyStrategy: active -> inactive | deactivated
- `LIM-R01` A workflow or task may declare an ordered chain of concurrency entries evaluated in array order, where each entry's expression computes the group key for a run or task.
- `LIM-R02` A concurrency group allows at most max_runs concurrent occupants, defaulting to 1, and each filled slot holds one run or task.
- `LIM-R03` When a concurrency limit is reached the limit strategy decides the outcome; CANCEL_IN_PROGRESS is the default and cancels the running occupant.
- `LIM-R04` CANCEL_NEWEST cancels the newly arriving task, while CANCEL_QUEUED_EXCEPT_NEWEST and CANCEL_QUEUED_EXCEPT_OLDEST cancel queued occupants except the newest or the oldest respectively.
- `LIM-R05` GROUP_ROUND_ROBIN shares capacity fairly among groups instead of letting the first group monopolize the limit.
- `LIM-R06` A tenant-scoped concurrency entry is keyed by name and shared across all workflows of the tenant, letting one strategy cap several workflows together.
- `LIM-R07` Concurrency chains whose tenant-scoped strategies are ordered inconsistently across workflow versions are rejected, because inconsistent orders can deadlock.
- `LIM-R08` A max_runs CEL expression can set the limit per concurrency group; a non-integer or negative result fails the task, and zero holds the group until a newer task raises it.
- `LIM-R09` A task or workflow may declare rate limits over a key with consumed units and a window duration from seconds through years, with optional CEL expressions for key, units and limit values.
- `LIM-R10` A worker registers typed slots (default and durable) with counts, and tasks may request slot units so heavy or durable work is bounded separately.
- `LIM-R11` A task cancelled for concurrency reasons is recorded with a concurrency-limit cancellation reason, and one cancelled for exceeding its schedule window is recorded as scheduling-timed-out.
- `LIM-R12` A concurrency strategy becomes inactive when it no longer has slots and no workflow version references it; tenant-scoped strategies are retired by a separate batched check.

**Stories:**
- `LIM-UC01` [P1] Developer caps concurrent runs of a workflow per tenant key (LIM-R01, LIM-R02, LIM-R03)
  - Given a workflow with concurrency max_runs 1 on a tenant expression, when a second run arrives while one is running, then the in-progress run is cancelled and the new run proceeds
  - Given the limit is not reached, when a run arrives, then it is queued normally
- `LIM-UC02` [P2] Developer shares one concurrency strategy across several workflows (LIM-R06, LIM-R07)
  - Given two workflows declare the same tenant-scoped strategy name, when runs from both arrive, then they compete for the same shared limit
  - Given two versions order tenant-scoped strategies inconsistently, when the second is registered, then registration is rejected
- `LIM-UC03` [P3] Developer smooths burst traffic with rate limits (LIM-R09)
  - Given a task with a rate limit of N units per hour keyed by tenant, when tasks exceed the budget, then excess tasks wait until the window resets

## triggers (TRG) - Event, webhook, cron and scheduled triggers that start workflow runs, with CEL-based filters and conditions that gate or skip tasks.
- **UserEvent**: event_id, key, payload, additional_metadata, scope, priority, seen_at, tenant_id
- **EventTrigger**: event_key, filters, scope
- **CronTrigger**: name, expression, input, additional_metadata, enabled
- **ScheduledRun**: workflow_name, scheduled_at, input
- **TaskConditions**: wait_for, skip_if, cancel_if
- States CronTrigger: active -> paused -> active | deleted
- States UserEvent: ingested -> matched | unmatched | replayed
- `TRG-R01` Events are pushed or bulk-pushed to the tenant with a key, a payload, optional additional metadata, priority and scope.
- `TRG-R02` A workflow version subscribes to event triggers by event key; only events whose key matches a trigger can start a run.
- `TRG-R03` Event filters and default filters are CEL expressions evaluated against the event and task data; CEL evaluation failures are recorded as observability events.
- `TRG-R04` An event's scope subsets the candidate filters evaluated for it, so scoped events do not evaluate unrelated triggers.
- `TRG-R05` Incoming webhook payloads are validated before they can trigger workflows, and failed validations are recorded with the webhook name and error text.
- `TRG-R06` A cron trigger references a workflow by name and stores a cron expression, optional input and additional metadata; expressions must parse with minute, hour, day-of-month, month and day-of-week fields.
- `TRG-R07` Cron triggers can be created, listed, retrieved, updated and deleted per tenant, and can be enabled or paused.
- `TRG-R08` When a cron expression fires, a workflow run is started with the configured input and additional metadata.
- `TRG-R09` A scheduled run starts a workflow at a chosen future time, separate from recurring cron triggers.
- `TRG-R10` A task can declare wait-for, skip-if and cancel-if conditions; when a skip condition is satisfied the task is skipped instead of running.
- `TRG-R11` A workflow run stores signals that can be awaited by durable tasks, and durable task invocations are counted per run for observability.
- `TRG-R12` Pushed events can be replayed individually so a previously ingested event re-evaluates its matching triggers.

**Stories:**
- `TRG-UC01` [P1] Event-driven workflow starts when a matching event arrives (TRG-R01, TRG-R02, TRG-R03)
  - Given a workflow triggered by event key order.created, when an event with that key is pushed, then a workflow run starts with the event payload as input
  - Given the event does not match the filter expression, when pushed, then no run starts
- `TRG-UC02` [P1] Developer schedules recurring work with a cron trigger (TRG-R06, TRG-R07, TRG-R08)
  - Given a valid 5-field cron expression, when the trigger is created, then it is registered and paused or active per its flag
  - Given the cron fires, when the scheduler runs, then a workflow run starts with the configured input
- `TRG-UC03` [P2] Operator replays an event after fixing a downstream bug (TRG-R12)
  - Given an event that was ingested but unmatched, when it is replayed, then its triggers are evaluated again and matching workflows start
- `TRG-UC04` [P3] Workflow gates tasks with skip and cancel conditions (TRG-R10)
  - Given a task whose skip-if condition evaluates true, when it becomes schedulable, then the task is skipped and dependents proceed

## workers (WRK) - Worker registration, typed slots, label-based affinity, sticky assignment, heartbeats and reassignment of tasks in Hatchet.
- **Worker**: worker_id, tenant_id, slots, slot_config, labels, max_runs, is_active, last_heartbeat, dispatcher_id
- **DesiredWorkerLabels**: value, required, comparator, weight
- **TaskAssignment**: task_id, worker_id, retry_count, dispatcher_id
- States Worker: registered -> active -> draining | offline
- `WRK-R01` A worker registers with a tenant, a slot configuration of typed slots (default and durable) and an optional maximum number of concurrent runs.
- `WRK-R02` A task may request slot units per slot type, so durable or heavy tasks consume dedicated capacity on the worker.
- `WRK-R03` A worker's labels describe its capabilities and a task's desired worker labels express affinity with a comparator, a required flag and a weight.
- `WRK-R04` Label comparators range from EQUAL through NOT_EQUAL and ordering comparisons; a required label that does not match excludes the worker.
- `WRK-R05` When multiple workers can run a task, affinity weights bias assignment toward better-matching workers.
- `WRK-R06` A sticky strategy SOFT or HARD on a workflow prefers reusing the worker that ran earlier tasks of the run, and a trigger may pin a desired worker id.
- `WRK-R07` Task assignments are delivered in bulk per dispatcher; a worker without a live dispatcher connection cannot receive new assignments.
- `WRK-R08` Workers heartbeat through their dispatcher; if no dispatcher records heartbeats for about a minute, task reassignment is paused.
- `WRK-R09` When a worker is evicted or lost, its running tasks are marked EVICTED and made available for reassignment to another worker.
- `WRK-R10` A task that keeps being reassigned fails once it reaches its maximum reassignment count rather than looping forever.
- `WRK-R11` On graceful shutdown a worker can pause itself through its token so it stops receiving new tasks while draining in-flight work.
- `WRK-R12` A worker may run serverless or child worker processes, and child workflows may target a desired worker through the parent context.

**Stories:**
- `WRK-UC01` [P1] Worker registers capacity and receives tasks matching its slots and labels (WRK-R01, WRK-R03, WRK-R07)
  - Given a worker registers with 4 default slots, when tasks are assigned, then at most 4 run concurrently on it
  - Given a task requires a label the worker lacks, when assignment is evaluated, then the worker is skipped
- `WRK-UC02` [P1] Workflow keeps steps on the same worker via sticky assignment (WRK-R06)
  - Given a workflow with a sticky strategy, when its first task completes on a worker, then subsequent tasks prefer that worker
- `WRK-UC03` [P2] System recovers tasks from a dead worker (WRK-R09, WRK-R10)
  - Given a worker stops heartbeating, when its tasks are detected, then they are marked EVICTED and reassigned to another worker
  - Given a task exceeds max reassignments, when reassignment is attempted again, then the task fails with a maximum-reassignment error

## tenants (TEN) - Tenants, members with role inheritance, invites, API tokens with capabilities and tenant-level entitlements in Hatchet.
- **Tenant**: tenant_id, name, entitlements, alerting, analytics_opt_out
- **TenantMember**: user_id, tenant_id, role
- **TenantInvite**: email, role, status, expires_at, tenant_id
- **ApiToken**: token_id, tenant_id, capabilities, read_only, next_alert_at
- States TenantMember: invited -> active -> removed
- States TenantInvite: pending -> accepted | rejected | expired
- States ApiToken: active -> revoked
- `TEN-R01` Every resource is scoped to a tenant; events, runs, workers, tokens and settings are isolated per tenant id.
- `TEN-R02` Member roles inherit downward: OWNER inherits ADMIN, ADMIN inherits MEMBER, and MEMBER inherits VIEWER.
- `TEN-R03` VIEWER can read runs, metrics and workers but cannot mutate workflows, workers or tenant settings.
- `TEN-R04` MEMBER can trigger, cancel and replay runs and manage workflows, workers, crons, events and filters, but cannot manage members or tokens.
- `TEN-R05` ADMIN can additionally manage members, invites, API tokens, tenant settings and Labs entitlements.
- `TEN-R06` OWNER can do everything an admin can plus invite or promote other owners.
- `TEN-R07` Users who have not verified their email are capped to reading their own profile and logging out regardless of role.
- `TEN-R08` In auth-disabled builds every request resolves to the NOAUTH role, which behaves like MEMBER plus tenant update.
- `TEN-R09` Invites are sent by admins or owners to an email with a role; invitees can accept or reject before expiration.
- `TEN-R10` API tokens carry named capabilities such as all, read-only and worker; a token may call an operation when any held capability grants it.
- `TEN-R11` Tokens stored without capabilities resolve to all, or to read-only when the token was created with the read-only flag.
- `TEN-R12` Some operations are unavailable to every token regardless of capabilities, including listing or creating tokens and changing Labs entitlements.
- `TEN-R13` A tenant may opt out of analytics and configure alerting destinations such as email groups or Slack webhooks.
- `TEN-R14` Tenant entitlements gate Labs features and are updatable only by owner-level permission.

**Stories:**
- `TEN-UC01` [P1] Owner sets up a tenant with members and roles (TEN-R01, TEN-R02, TEN-R05, TEN-R06)
  - Given an owner invites a member with the MEMBER role, when the invite is accepted, then the member can trigger and manage runs but not tokens
  - Given a viewer member calls a write endpoint, when authorization runs, then the request is denied
- `TEN-UC02` [P1] CI system authenticates with a scoped API token (TEN-R10, TEN-R11, TEN-R12)
  - Given a worker-capability token, when the worker registers and receives tasks, then the calls succeed
  - Given a read-only token calls a mutating operation, when authorization runs, then the request is denied
  - Given any token calls ApiTokenCreate, when authorization runs, then the call is always denied
- `TEN-UC03` [P2] Unverified user has restricted access (TEN-R07)
  - Given a user who has not verified email but holds ADMIN role, when they call a member-management endpoint, then the request is denied

## Non-functional
- `NF01` Task assignment is delivered in bulk per dispatcher through message queues backed by PostgreSQL, so the scheduler can recover queued work after a restart.
- `NF02` Every state change of runs, tasks, events and workers is persisted in PostgreSQL before acknowledgement, giving durable execution semantics.
- `NF03` CEL expressions evaluate filters, concurrency keys, rate-limit keys, idempotency keys and max-runs expressions server-side; evaluation failures are recorded as observability events.
- `NF04` REST APIs are versioned under /api/v1 with an OpenAPI contract, and gRPC services serve SDK worker, event-ingestion and admin traffic.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream hatchet-dev/hatchet at commit 91c33bd38b94f9ac5382e2e9495a17dfc6f274e6 on branch main; coverage is partial.
- `A02` Client SDK protocol details (poll loops, durable task resumption on the client) are out of scope; only server-observable contracts are specified.
- `A03` The frontend SPA and Hatchet Cloud-specific features are out of scope; only the open-source server behavior is specified.

## Constraints
- **team**: hatchet-dev maintainers and community contributors
- **deadline**: na: open-source project with continuous releases
- **budget_monthly**: na: self-hosted open-source deployment
- **infra_allowed**: ['PostgreSQL 15+', 'Docker Compose (docker-compose.yml)', 'Kubernetes via upstream Helm chart', 'OpenTelemetry collector (optional)']
- **infra_forbidden**: ['dedicated message broker as sole queue (Kafka/RabbitMQ/NATS)', 'SQLite-only persistence']

## Technical plan
- **api**: Go services (cmd/, internal/services) — chi/echo HTTP REST under /api/v1 plus ConnectRPC/gRPC endpoints (NF04)
- **database**: PostgreSQL as both durability store and message queue (SERVER_MSGQUEUE_KIND=postgres)
- **engine**: internal/ scheduler + dispatcher assigning task runs to workers in bulk
- **expressions**: CEL (cel-go) evaluated server-side for filters, concurrency, rate limits, idempotency (NF03)
- **scheduling**: gocronutils-based cron scheduler for CronTrigger/ScheduledRun
- **observability**: OpenTelemetry traces/metrics via otel exporters
- **frontend**: separate SPA (frontend/) — out of spec scope
- `D01` Use PostgreSQL tables as the message queue and durability layer instead of a dedicated broker
  - because: NF01 and NF02 require durable, recoverable task state; upstream sets SERVER_MSGQUEUE_KIND=postgres and documents Postgres-backed durability as the differentiator
  - rejected: Kafka/RabbitMQ/NATS as the queue backbone
  - accepted_loss: throughput ceiling around 10k tasks/second and heavier DB load than broker-based queues
  - revisit_when: measured throughput exceeds what PostgreSQL-backed queues sustain
- `D02` Evaluate all dynamic expressions (CEL) server-side: event filters, concurrency keys, rate-limit keys, idempotency and max-runs
  - because: NF03 requires consistent server-side evaluation with failures recorded as observability events
  - rejected: client-side or SDK-side expression evaluation
  - accepted_loss: CEL evaluation latency on the dispatch path
  - revisit_when: expression evaluation shows up in dispatcher latency profiles
- `D03` Expose both a versioned REST API (/api/v1, OpenAPI) and ConnectRPC/gRPC services for SDK workers and event ingestion
  - because: NF04 documents the dual surface: REST for management, gRPC for worker streaming and ingestion
  - rejected: REST-only or gRPC-only API
  - accepted_loss: two API surfaces to keep contract-compatible
  - revisit_when: one surface stops being used by SDKs
- `D04` Dispatch task assignments in bulk per dispatcher with worker slot/label matching and stickiness
  - because: WRK rules require slot accounting, label selectors and sticky reassignment to keep workers efficient
  - rejected: one-message-per-task round trips to workers
  - accepted_loss: assignment batches can delay tail tasks behind bulk sends
  - revisit_when: tail latency complaints appear under low load
- `D05` Pin each WorkflowRun to the WorkflowVersion that triggered it; new pushes create new versions
  - because: RUN rules require runs to execute the exact task graph they started with while definitions evolve
  - rejected: mutable workflow definitions resolved at execution time
  - accepted_loss: version retention and storage growth
  - revisit_when: version storage cost becomes significant

## Data model
- **Tenant**: tenant_id, name, entitlements, alerting, analytics_opt_out
  - tenant_id -> TenantMember (one-to-many)
  - tenant_id -> TenantInvite (one-to-many)
  - tenant_id -> ApiToken (one-to-many)
  - tenant_id -> Worker (one-to-many)
- **TenantMember**: user_id, tenant_id, role
  - tenant_id -> Tenant (many-to-one)
- **TenantInvite**: email, role, status, expires_at, tenant_id
  - tenant_id -> Tenant (many-to-one)
- **ApiToken**: token_id, tenant_id, capabilities, read_only, next_alert_at
  - tenant_id -> Tenant (many-to-one)
- **WorkflowVersion**: name, version, tasks, event_triggers, cron_triggers, on_failure_task, concurrency, idempotency, requires_auth
- **WorkflowRun**: external_id, workflow_name, status, priority, input, additional_metadata, parent_run_id, child_index, child_key, idempotency_key
  - parent_run_id -> WorkflowRun (many-to-one)
  - workflow_run_id -> TaskRun (one-to-many)
- **TaskRun**: external_id, readable_id, workflow_run_id, status, retry_count, error, output, parents, worker_id
  - workflow_run_id -> WorkflowRun (many-to-one)
  - worker_id -> Worker (many-to-one)
  - task_id -> TaskAssignment (one-to-many)
- **ConcurrencyStrategy**: expression, max_runs, limit_strategy, name, is_tenant_scoped, max_runs_expression, slots, workflow_run_id
  - workflow_run_id -> WorkflowRun (many-to-one)
- **RateLimit**: key, units, key_expr, units_expr, duration
- **WorkerSlotConfig**: slot_type, count
- **UserEvent**: event_id, key, payload, additional_metadata, scope, priority, seen_at, tenant_id
- **EventTrigger**: event_key, filters, scope
- **CronTrigger**: name, expression, input, additional_metadata, enabled
- **ScheduledRun**: workflow_name, scheduled_at, input
- **TaskConditions**: wait_for, skip_if, cancel_if
- **Worker**: worker_id, tenant_id, slots, slot_config, labels, max_runs, is_active, last_heartbeat, dispatcher_id
  - tenant_id -> Tenant (many-to-one)
  - worker_id -> TaskRun (one-to-many)
  - worker_id -> TaskAssignment (one-to-many)
- **DesiredWorkerLabels**: value, required, comparator, weight
- **TaskAssignment**: task_id, worker_id, retry_count, dispatcher_id
  - worker_id -> Worker (many-to-one)

## Contracts
- Contract `run_api` [http] runs -> app clients -> SDK clients (Python, TypeScript, Go, Ruby) (RUN-R01, RUN-R02, RUN-R03, RUN-R04, RUN-R05, RUN-R06, RUN-R07, RUN-R08, RUN-R09, RUN-R10, RUN-R11, RUN-R12, RUN-R13, RUN-R14, LIM-R01, LIM-R02, LIM-R03, LIM-R04, LIM-R05, LIM-R06, LIM-R07, LIM-R08, LIM-R09, LIM-R10, LIM-R11, LIM-R12)
  - idempotency: workflow runs accept idempotency keys; retried triggers dedupe by key
- Contract `worker_dispatch` [event] runs -> workers (WRK-R01, WRK-R02, WRK-R03, WRK-R04, WRK-R05, WRK-R06, WRK-R07, WRK-R08, WRK-R09, WRK-R10, WRK-R11, WRK-R12)
  - idempotency: task assignments are persisted in the PostgreSQL queue; workers resync assignments on reconnect
  - on_failure: unacknowledged assignments return to the queue after dispatcher timeout and are reassigned to another worker
- Contract `event_ingestion` [event] triggers -> runs (TRG-R01, TRG-R02, TRG-R03, TRG-R04, TRG-R05, TRG-R06, TRG-R07, TRG-R08, TRG-R09, TRG-R10, TRG-R11, TRG-R12)
  - idempotency: user events carry event_id; duplicate ingestion is deduplicated by key and scope
  - on_failure: failed CEL filter evaluation is recorded as an observability event; the event remains visible for inspection
- Contract `cron_schedule` [job] triggers -> runs (TRG-R01, TRG-R02, TRG-R03, TRG-R04, TRG-R05, TRG-R06, TRG-R07, TRG-R08, TRG-R09, TRG-R10, TRG-R11, TRG-R12)
  - idempotency: scheduled runs are keyed by workflow name and scheduled_at; missed ticks coalesce per cron rules
  - on_failure: a failed schedule tick is retried on the next tick; the ScheduledRun row records the outcome
- Contract `tenant_api` [http] tenants -> app clients (TEN-R01, TEN-R02, TEN-R03, TEN-R04, TEN-R05, TEN-R06, TEN-R07, TEN-R08, TEN-R09, TEN-R10, TEN-R11, TEN-R12, TEN-R13, TEN-R14)
  - idempotency: member, invite and token operations are idempotent per tenant and identifier

---
Gate status: OK
