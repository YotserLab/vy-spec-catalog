# Spec (generated; do not edit)

**Python-native workflow orchestration platform pairing an SDK of flows and tasks with a server that schedules deployment runs onto work pools executed by workers.**  (size L)

**Users:** flow_author: Developer who defines flows, tasks, parameters and deployments in Python; operator: User who deploys, schedules, monitors and cancels flow runs via CLI, UI or API; worker_operator: Operator who runs workers and agents that poll work pools for scheduled runs; viewer: Read-only user inspecting runs, logs, states and deployments

**Scope:** Flow and task authoring model: decorators, parameters, task runners, retries, caching, results, hooks and subflows; Deployment model: schedules of cron/interval/rrule types, parameters, paused flag, parameter schema enforcement, concurrency limits and pull steps; Work pools, work queues and workers: pool and queue statuses, priorities, pause, concurrency slots, worker heartbeats and work stealing; State machine: state types, terminal states, server-side orchestration policies, retry, pause, suspend, cancel and crash handling; Run lifecycle: scheduler service creating scheduled runs, late-run marking, run counting, empirical policy, logs and events

**Out of scope:** Provider integrations (prefect-aws, prefect-dbt and other separate packages); React/Vue UI internals and static assets; Prefect Cloud-only features (RBAC, deployment disable, enhanced workspaces); Blocks, artifacts and variables beyond their role in parameter and credential resolution; Automations and event triggers beyond the core scheduling path; Deployment packaging internals (Docker image builds, bundle creation details)

## flows (FLW) - Flow and task authoring: decorators, parameters, task runners, retries, caching, result persistence, hooks, subflows and the client/server state split.
- **Flow**: name, entrypoint, parameters_schema, retries, retry_delay_seconds
- **Task**: name, cache_key_fn, cache_expiration, retries
- **FlowRun**: flow_id, deployment_id, state, parameters, run_count
- **TaskRun**: flow_run_id, task_key, dynamic_key, state, run_count
- States TaskRun: scheduled -> pending -> running -> completed | failed | crashed | cancelled
- States FlowRun: scheduled -> pending -> running -> completed | failed | cancelled | crashed
- `FLW-R01` The flow decorator registers a function as a flow, and a plain function passed to the engine entrypoint is auto-converted into a flow.
- `FLW-R02` Flow parameters are validated against the function signature, and deployments can enforce the generated parameter schema.
- `FLW-R03` A flow run and its task runs are distinct persisted entities; each task run belongs to exactly one flow run.
- `FLW-R04` Task results are persisted through configurable result storage blocks and carried inside states as serialized data.
- `FLW-R05` Flow state transitions are proposed by the client engine and accepted or rejected by server orchestration rules.
- `FLW-R06` Task run states are advanced locally by the task engine and reported to the server through prefect.task_run events.
- `FLW-R07` A failed task retries inside the task engine up to its retries limit, tracking attempts in run_count.
- `FLW-R08` Flow retries are decided server-side; a failed transition is rejected and replaced by an AwaitingRetry state while retries remain.
- `FLW-R09` Calling a flow inside another flow creates a child flow run whose terminal state gates the parent's progress.
- `FLW-R10` A task with a cache key skips execution and reuses the stored result while the cache entry is valid.
- `FLW-R11` Flow run parameters larger than the configured limit, defaulting to 512 KB, are rejected with a validation error.
- `FLW-R12` A running flow can be paused, suspended or cancelled; suspension is delivered to the engine through a suspension request event.
- `FLW-R13` Lifecycle hooks run around flow execution for completion, failure, cancellation and crash outcomes.
- `FLW-R14` Task concurrency inside a flow is controlled by a task runner, with thread and process pool implementations available.
- `FLW-R15` Submitting nested tasks to a bounded thread pool runner emits a deadlock warning when all workers are busy.

**Stories:**
- `FLW-UC01` [P1] Author defines a flow with tasks and runs it locally (FLW-R01, FLW-R03, FLW-R04)
  - Given a decorated flow, when it runs locally, then a flow run and one task run per task are created with states tracked on the server
- `FLW-UC02` [P1] A failed task retries without failing the flow (FLW-R07, FLW-R08)
  - Given a task with retries 2, when it fails once, then it retries and the flow only fails after retries are exhausted
- `FLW-UC03` [P2] Cached task avoids recomputation (FLW-R10)
  - Given a task with a valid cache entry, when the flow runs again, then the task returns the cached result without executing
- `FLW-UC04` [P2] Operator suspends a flow run waiting on external input (FLW-R12)
  - Given a running flow, when suspension is requested, then the flow parks until resumed or cancelled

## deployments (DEP) - Deployment model: binding flows to work pools with schedules, parameters, paused state, parameter schema enforcement, concurrency limits, pull steps and versioning.
- **Deployment**: name, flow_id, version, work_pool_name, work_queue_name, paused, concurrency_limit, enforce_parameter_schema, parameters, job_variables, pull_steps, tags
- **DeploymentSchedule**: deployment_id, schedule, active, max_scheduled_runs, parameters
- States Deployment: active -> paused -> active
- States DeploymentSchedule: active -> inactive
- `DEP-R01` A deployment binds a flow to a work pool and queue together with parameters, infrastructure overrides and pull steps.
- `DEP-R02` Deployment schedules support cron, interval and rrule types, normalized with an explicit timezone on write.
- `DEP-R03` A paused deployment produces no scheduled flow runs until unpaused.
- `DEP-R04` enforce_parameter_schema defaults to true and rejects run parameters that violate the flow signature.
- `DEP-R05` Updating a deployment's schedules preserves the active state of schedules whose definition is unchanged.
- `DEP-R06` A deployment concurrency limit admits at most N running flow runs via renewable leases released on terminal states.
- `DEP-R07` Pull steps describe how a worker obtains the code, such as git clone or image build instructions.
- `DEP-R08` Deployments carry an optional version string recorded in version_info for traceability.
- `DEP-R09` Runner deployments are created programmatically when flows are added to a runner, carrying work pool defaults.
- `DEP-R10` Every scheduled flow run records its deployment id, scheduled time and the schedule parameters snapshot.
- `DEP-R11` Deployment tags propagate to created flow runs for filtering and organization.
- `DEP-R12` job_variables override worker infrastructure settings at run dispatch time.
- `DEP-R13` Manually triggered runs through a deployment inherit its parameters, tags and infrastructure overrides.

**Stories:**
- `DEP-UC01` [P1] Author deploys a flow to a work pool with a cron schedule (DEP-R01, DEP-R02, DEP-R03)
  - Given a deployment with an active cron schedule, when the server scheduler iterates, then scheduled flow runs appear at each occurrence
- `DEP-UC02` [P1] Operator pauses a deployment during an incident (DEP-R03)
  - Given a paused deployment, when the scheduler runs, then no new flow runs are created until it is unpaused
- `DEP-UC03` [P2] Deployment concurrency limit serializes expensive runs (DEP-R06)
  - Given a concurrency limit of 1, when two runs are triggered, then the second waits until the first reaches a terminal state
- `DEP-UC04` [P2] Invalid parameters are rejected before a run is created (DEP-R04)
  - Given enforce_parameter_schema true, when a trigger omits a required parameter, then the request fails validation

## work-pools (WPL) - Work pools, work queues and workers: pool and queue lifecycle statuses, priorities, pause, concurrency slots, worker heartbeats and work stealing.
- **WorkPool**: name, type, status, default_queue_id, concurrency_limit
- **WorkQueue**: name, work_pool_id, priority, is_paused, concurrency_limit, last_polled, status
- **Worker**: name, work_pool_id, last_heartbeat_time, status
- States WorkPool: ready -> not_ready -> paused -> ready
- States WorkQueue: ready -> not_ready -> paused -> ready
- States Worker: online -> offline
- `WPL-R01` A work pool has a type that determines how workers execute runs, with process as the default local type.
- `WPL-R02` Work queues inside a pool have a priority where lower numbers dispatch first, plus optional pause and concurrency limits.
- `WPL-R03` A pool reports READY when at least one of its workers is online, NOT_READY otherwise, and PAUSED when paused.
- `WPL-R04` Workers poll their queues for scheduled flow runs and publish heartbeats that keep them online.
- `WPL-R05` A worker whose heartbeat goes stale transitions to OFFLINE and stops receiving new work.
- `WPL-R06` Pausing a work queue stops dispatch of its scheduled runs without affecting other queues in the pool.
- `WPL-R07` A queue concurrency limit caps concurrent flow runs through counted active slots.
- `WPL-R08` An idle worker may pull scheduled runs from lower-priority queues in the same pool when its own queue is empty.
- `WPL-R09` A default agent work pool is provisioned for local development so runs work without explicit pool setup.
- `WPL-R10` Deployments are assigned to a pool and queue; runs inherit that assignment at dispatch.
- `WPL-R11` Queue status flips to READY when a worker polls it recently and to NOT_READY after unpausing without recent polls.
- `WPL-R12` A paused work pool stops delivery of all its queued work regardless of individual queue states.

**Stories:**
- `WPL-UC01` [P1] Worker polls a pool queue and executes a scheduled run (WPL-R02, WPL-R04, WPL-R10)
  - Given a deployment scheduled to a queue, when its scheduled time arrives and a worker is polling, then the worker receives the run and executes it
- `WPL-UC02` [P1] Operator pauses a queue during an incident (WPL-R06, WPL-R12)
  - Given a paused queue, when runs are scheduled to it, then they accumulate without dispatch until unpaused
- `WPL-UC03` [P2] Work stealing balances load across queues (WPL-R08)
  - Given an idle worker on a high-priority queue, when lower queues have scheduled runs, then the worker picks them up
- `WPL-UC04` [P2] Dead worker is detected and its runs recovered (WPL-R05)
  - Given a worker that stops heartbeating, when the timeout passes, then it reports OFFLINE and its unfinished runs are marked crashed

## states (STA) - State machine: state types and terminal states, server-side orchestration policies for flow runs, retry, pause, suspend, cancel and crash semantics.
- **State**: type, name, timestamp, message, data, state_details
- **FlowRunState**: flow_run_id, state
- **TaskRunState**: task_run_id, state
- States FlowRunState: scheduled -> pending -> running -> completed | failed | cancelled | crashed
- States TaskRunState: scheduled -> pending -> running -> completed | failed | crashed | cancelled
- `STA-R01` State types are scheduled, pending, running, completed, failed, cancelled, crashed, paused, cancelling plus internal awaiting and late variants.
- `STA-R02` Terminal states are completed, cancelled, failed and crashed; no transition leaves a terminal state.
- `STA-R03` Every flow state transition is proposed to the server and accepted or rejected by orchestration policies.
- `STA-R04` Orchestration rules may reject a proposed state and instruct the client to enter a different state instead.
- `STA-R05` An awaiting-retry state carries a scheduled time; the run is not eligible until that time passes.
- `STA-R06` Cancelling is transitional; if the worker does not confirm cancellation within the timeout the run is marked crashed.
- `STA-R07` Pausing a flow stops scheduling of its remaining task runs until the flow is resumed.
- `STA-R08` Reaching a terminal state releases held flow-level and deployment-level concurrency leases.
- `STA-R09` Crashed indicates infrastructure failure such as a dead worker, distinct from failed which indicates user code error.
- `STA-R10` A guard rejects transitions that would discard already persisted result data, including forced transitions.
- `STA-R11` Every accepted state transition appends a timestamped record to the run state history.
- `STA-R12` States carry optional name, message, data payload and state details that persist across transitions.

**Stories:**
- `STA-UC01` [P1] Server accepts or rejects a proposed flow state (STA-R03, STA-R04)
  - Given a running flow proposing failed with retries remaining, when orchestration evaluates, then the transition is rejected in favor of awaiting retry
- `STA-UC02` [P1] Terminal state frees concurrency capacity (STA-R02, STA-R08)
  - Given a flow holding a deployment concurrency lease, when it completes, then the lease is released and a waiting run may start
- `STA-UC03` [P2] Cancellation times out into crashed (STA-R06, STA-R09)
  - Given a cancelling run whose worker never confirms, when the timeout expires, then the run is marked crashed

## runs (RUN) - Flow run lifecycle: scheduler-created scheduled runs, late marking, run counting, empirical policy, worker dispatch, cancellation cleanup, logs and events.
- **FlowRun**: id, name, flow_id, deployment_id, state, parameters, run_count, empirical_policy, scheduled_time, next_scheduled_start_time, infrastructure_pid, tags
- **FlowRunState**: flow_run_id, state
- **TaskRunRecorder**: flow_run_id, task_key, dynamic_key
- States FlowRun: scheduled -> late -> pending -> running -> completed | failed | cancelled | crashed
- `RUN-R01` A perpetual scheduler service creates scheduled flow runs from active deployment schedules in bounded batches.
- `RUN-R02` A scheduled run becomes eligible only when its scheduled time is reached; workers ignore future runs.
- `RUN-R03` A run that misses its scheduled window is marked late by a dedicated monitor service.
- `RUN-R04` run_count increments on each execution attempt and bounds retry eligibility.
- `RUN-R05` The empirical policy snapshot records runtime settings such as retries and retry delay for observability.
- `RUN-R06` Job variables and infrastructure overrides are applied when a worker dispatches the run.
- `RUN-R07` Cancellation sends a cleanup message to the worker; the run ends cancelled on confirmation or crashed on timeout.
- `RUN-R08` Run logs and events stream to the server over WebSocket subscriptions and persist through buffered writers.
- `RUN-R09` Task run records upsert by flow run, task key and dynamic key so retries update rather than duplicate.
- `RUN-R10` Flow run names default to a timestamped value and can be customized per run.
- `RUN-R11` Subflow runs link to their parent task run so hierarchies are navigable.
- `RUN-R12` Run parameters are stored with the flow run input so executions are reproducible.

**Stories:**
- `RUN-UC01` [P1] Scheduler materializes deployment schedules into flow runs (RUN-R01, RUN-R02)
  - Given a deployment with an hourly schedule, when the scheduler iterates, then a scheduled run exists for each occurrence within the configured bounds
- `RUN-UC02` [P1] Overdue run is flagged late (RUN-R03)
  - Given a scheduled run whose time passed without pickup, when the late monitor evaluates it, then its state becomes late
- `RUN-UC03` [P2] Operator cancels a stuck run (RUN-R07)
  - Given a running flow, when cancel is requested, then the worker receives cleanup and the run ends cancelled or crashed
- `RUN-UC04` [P2] Task retries update the same task run record (RUN-R09)
  - Given a task that retries, when each attempt reports state, then the same task run row is updated rather than duplicated

## Non-functional
- `NF01` Flow run parameters are limited to 512 KB serialized by default; larger payloads are rejected with a 422 error.
- `NF02` The server scheduler creates scheduled runs in bounded batches governed by loop interval, batch size and min/max run settings.
- `NF03` Task run events and logs are persisted through buffered consumers that flush periodically, so a database outage pauses recording without crashing the server.
- `NF04` Every migration and query supports both SQLite and PostgreSQL, and SQLite read-then-write transactions use immediate locking.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream PrefectHQ/prefect at commit ee7ae1412bbea372bc7bb5bf692e81a5f3da9871 on branch main.
- `A02` Coverage focuses on the OSS server, SDK engines and worker layer; Prefect Cloud-only RBAC and workspace features are out of scope.
- `A03` Flow state transitions are authoritative on the server via orchestration rules while task run states are managed client-side and reported as events.

## Constraints
- **team**: PrefectHQ upstream plus self-hosted operators; Apache-2.0
- **deadline**: na: ongoing open-source orchestration project
- **budget_monthly**: na: self-hosted server; Prefect Cloud is optional
- **requires_postgres**: False
- **infra_allowed**: ['single uvicorn server process backed by SQLite (dev) or PostgreSQL', 'worker agents polling work pools over HTTP', 'process or Docker work pools running flow code', 'optional Redis for concurrency limit and limiter backends', 'blocks and artifacts stored in the configured storage backend']
- **infra_forbidden**: ['mandatory Prefect Cloud account', 'mandatory external message broker for core scheduling', 'mandatory container-orchestrator-only worker runtime']

## Technical plan
- **sdk**: Python prefect SDK with @flow/@task decorators, parameters, retries, caching and subflows
- **server**: FastAPI server (uvicorn) backed by SQLite or PostgreSQL
- **orchestration**: server-side orchestration rules producing authoritative flow run states
- **scheduling**: scheduler service creating scheduled runs in bounded batches
- **execution**: worker agents polling work pools; process or Docker work pools
- **storage**: database for runs and states plus optional artifact and variable storage backends
- `D01` Make flow run state transitions authoritative on the server via orchestration rules while task run states are managed client-side and reported as events
  - because: A03: the server can enforce pause, resume, retry and crash policies it alone observes
  - rejected: letting workers decide and persist final flow run states directly
  - accepted_loss: every state change costs a server round-trip and orchestration-rule evaluation
  - revisit_when: orchestration latency becomes the bottleneck for high-frequency task graphs
- `D02` Decouple scheduling from execution through work pools and work queues polled by worker agents
  - because: constraints.infra_allowed sanctions workers polling pools over HTTP, so the server never pushes into user infrastructure
  - rejected: the server executing flow code in-process or requiring a broker between scheduler and workers
  - accepted_loss: workers must poll, adding pickup latency to scheduled runs
  - revisit_when: sub-second pickup latency becomes a requirement
- `D03` Cap flow run parameters at 512 KB serialized and reject larger payloads with a 422 error
  - because: NF01 keeps run payloads small enough for database storage and API transport
  - rejected: unbounded parameter payloads stored inline
  - accepted_loss: large inputs must move to variables, blocks or external storage
  - revisit_when: a supported storage backend can hold large parameters transparently
- `D04` Support both SQLite and PostgreSQL for every migration and query, using immediate locking for SQLite read-then-write transactions
  - because: NF04 lets the OSS server run from a single process for development while scaling to PostgreSQL in production
  - rejected: PostgreSQL-only persistence
  - accepted_loss: every query must stay portable across both dialects
  - revisit_when: SQLite support is dropped upstream
- `D05` Persist task run events and logs through buffered consumers that flush periodically
  - because: NF03 keeps a database outage from crashing workers; recording pauses and resumes
  - rejected: synchronous per-event database writes on the hot path
  - accepted_loss: recent events can be lost if the process dies before a flush
  - revisit_when: audit-grade event durability becomes a requirement

## Data model
- **Flow**: name, entrypoint, parameters_schema, retries, retry_delay_seconds
  - flow_id -> Deployment (one-to-many)
  - flow_id -> FlowRun (one-to-many)
- **Task**: name, cache_key_fn, cache_expiration, retries
  - task_key -> TaskRun (one-to-many)
- **FlowRun**: flow_id, deployment_id, state, parameters, run_count
  - flow_id -> Flow (many-to-one)
  - deployment_id -> Deployment (many-to-one)
  - flow_run_id -> TaskRun (one-to-many)
  - flow_run_id -> FlowRunState (one-to-many)
- **TaskRun**: flow_run_id, task_key, dynamic_key, state, run_count
  - flow_run_id -> FlowRun (many-to-one)
  - task_key -> Task (many-to-one)
  - task_run_id -> TaskRunState (one-to-many)
  - dynamic_key -> TaskRunRecorder (one-to-one)
- **Deployment**: name, flow_id, version, work_pool_name, work_queue_name, paused, concurrency_limit, enforce_parameter_schema, parameters, job_variables, pull_steps, tags
  - flow_id -> Flow (many-to-one)
  - work_pool_name -> WorkPool (many-to-one)
  - work_queue_name -> WorkQueue (many-to-one)
  - deployment_id -> DeploymentSchedule (one-to-many)
  - deployment_id -> FlowRun (one-to-many)
- **DeploymentSchedule**: deployment_id, schedule, active, max_scheduled_runs, parameters
  - deployment_id -> Deployment (many-to-one)
- **WorkPool**: name, type, status, default_queue_id, concurrency_limit
  - default_queue_id -> WorkQueue (many-to-one)
  - name -> WorkQueue (one-to-many)
  - work_pool_id -> Worker (one-to-many)
  - work_pool_name -> Deployment (one-to-many)
- **WorkQueue**: name, work_pool_id, priority, is_paused, concurrency_limit, last_polled, status
  - work_pool_id -> WorkPool (many-to-one)
  - work_pool_id -> Worker (one-to-many)
  - work_queue_name -> Deployment (one-to-many)
- **Worker**: name, work_pool_id, last_heartbeat_time, status
  - work_pool_id -> WorkPool (many-to-one)
  - work_pool_id -> WorkQueue (many-to-one)
- **State**: type, name, timestamp, message, data, state_details
- **FlowRunState**: flow_run_id, state
  - flow_run_id -> FlowRun (many-to-one)
  - state -> State (many-to-one)
- **TaskRunState**: task_run_id, state
  - task_run_id -> TaskRun (many-to-one)
  - state -> State (many-to-one)
- **TaskRunRecorder**: flow_run_id, task_key, dynamic_key
  - flow_run_id -> FlowRun (many-to-one)
  - task_key -> Task (many-to-one)

## Contracts
- Contract `flow_definition_api` [http] flows -> deployments -> flows (FLW-R01, FLW-R04, FLW-R08, FLW-R12)
  - idempotency: flow registration is keyed by entrypoint and version
- Contract `deployment_management` [http] deployments -> deployments -> flows -> work-pools (DEP-R01, DEP-R04, DEP-R08, DEP-R11, WPL-R05)
  - idempotency: deployment updates are versioned; pausing and concurrency limits apply to new runs only
- Contract `scheduled_run_creation` [job] deployments -> runs (DEP-R02, DEP-R06, DEP-R10, RUN-R02)
  - idempotency: the scheduler creates runs in bounded batches; max_scheduled_runs caps catch-up
  - on_failure: a failed scheduler loop retries on the next interval; already-created runs are untouched
- Contract `work_submission` [queue] runs -> work-pools (RUN-R04, RUN-R07, WPL-R03, WPL-R08)
  - idempotency: each flow run is submitted once per run_count attempt to its deployment's pool and queue
  - on_failure: unsubmitted runs stay scheduled and are retried by the scheduler; pool pause defers pickup
- Contract `worker_polling` [http] work-pools -> flows (WPL-R01, WPL-R06, WPL-R10, RUN-R09)
  - idempotency: workers poll for work; a crashed worker's lease expires and the run is rescheduled
- Contract `state_reporting` [event] flows -> runs -> states (STA-R01, STA-R05, STA-R09, RUN-R05, RUN-R10)
  - idempotency: state events carry run identity; duplicate or stale events are ignored by orchestration rules
  - on_failure: buffered consumers flush periodically per NF03; a database outage pauses recording without crashing workers

---
Gate status: OK
