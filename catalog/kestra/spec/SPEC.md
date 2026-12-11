# Spec (generated; do not edit)

**Orchestration platform where teams define declarative flows in YAML and execute them as stateful executions on schedules, triggers and API calls.**  (size M)

**Users:** author: User who writes and manages flow definitions in a namespace; operator: User who runs, kills, restarts and monitors executions; api_client: External integration calling the REST API; scheduler: Internal scheduler service that evaluates triggers and dispatches executions; worker: Internal worker process that runs tasks

**Scope:** flow validation, creation, update with revisions, deletion and trigger recomputation; execution state machine, killing, restart and child execution cascading; execution concurrency limits and queue behavior; task retry policies and backoff computation; trigger states, disable and re-enable recovery, missed schedule recovery

**Out of scope:** authentication, users, tenants administration and RBAC details; worker task plugin implementations and runner internals; frontend UI behavior; dashboards, apps, KV store and namespace files; enterprise governance plugins beyond noted EE divergences

## flows (FLW) - Flow definition validation, creation, revisioned updates, deletion and downstream recomputation.
- **Flow**: id, namespace, tenant_id, revision, source, tasks, triggers, inputs, deleted, concurrency
- **FlowTopology**: flow_uid, edges, computed_at_revision
- States Flow: draft -> published -> revisioned | soft_deleted
- `FLW-R01` A flow with a null or blank YAML source is rejected at creation and update.
- `FLW-R02` Non-draft flows are strictly parsed, rejecting unknown and duplicate properties; drafts may be saved invalid and fail at execution time instead.
- `FLW-R03` Validation parses the source after governance is applied, so a required property supplied by governance keeps the flow valid.
- `FLW-R04` Missing plugin types are best-effort auto-installed before validation; a failed install leaves the invalid-type validation error in place.
- `FLW-R05` A namespace must exist before a flow can be created in it.
- `FLW-R06` Duplicate task ids across the flow are rejected, as are duplicate trigger ids and duplicate input names.
- `FLW-R07` A flow that recursively calls itself through subflow tasks is rejected at validation.
- `FLW-R08` Cyclic dependencies between flows are detected and rejected at save time.
- `FLW-R09` Every update increments the flow revision by one.
- `FLW-R10` Deleting a flow is a soft delete that writes a delete marker; the marker copies a draft's triggers but the scheduler notification uses the last published revision's triggers.
- `FLW-R11` Recreating a flow whose previous revision was soft-deleted emits trigger-created events so scheduler state is rebuilt from nothing.
- `FLW-R12` Create, update and delete each asynchronously recompute the flow topology, recompute trigger events for the scheduler, emit to the flow queue and update concurrency limits.
- `FLW-R13` A topology computation that finishes after a newer flow revision exists is discarded rather than overwriting fresher topology.

**Stories:**
- `FLW-UC01` [P1] Author publishes a valid new flow (FLW-R01, FLW-R02, FLW-R05, FLW-R06, FLW-R12)
  - Given a blank source, when the author saves, then the request is rejected
  - Given two tasks with the same id, when the author saves a non-draft flow, then validation reports the duplicate id
  - Given a namespace that does not exist, when the author creates the flow, then it is rejected
- `FLW-UC02` [P1] Author iterates on a flow across revisions (FLW-R09, FLW-R13)
  - Given a flow at revision 3, when the author updates it, then the stored revision is 4
  - Given a topology computation started before another update, when it finishes after the newer revision was saved, then its result is discarded
- `FLW-UC03` [P1] Author deletes and recreates a flow with triggers (FLW-R10, FLW-R11)
  - Given a deleted flow, when the delete marker is written, then the scheduler receives trigger-deleted events for the last published revision's triggers
  - Given a recreated flow after soft deletion, when it is saved, then trigger-created events are emitted so state is rebuilt
- `FLW-UC04` [P2] Author saves work in progress as a draft (FLW-R02)
  - Given a syntactically invalid definition, when saved as draft, then it is stored but fails validation at execution time

## executions (EXE) - Execution state machine, termination classes, kill and restart rules, child cascading and concurrency limits.
- **Execution**: id, flow_id, namespace, tenant_id, state, task_runs, labels, inputs, trigger, kind
- **TaskRun**: id, execution_id, task_id, state, attempts, outputs
- **ConcurrencyLimit**: flow_id, limit, behavior, queue_limit, running_count
- States Execution: created -> submitted | queued -> running -> success | warning | failed | killed | cancelled | retried | skipped, with pausing/paused, killing and breakpoint intermediate states
- `EXE-R01` Terminal states are exactly FAILED, WARNING, SUCCESS, KILLED, CANCELLED, RETRIED, SKIPPED and RESUBMITTED.
- `EXE-R02` Terminal-in-error states are FAILED, KILLED and CANCELLED; WARNING and SUCCESS are terminal without failure.
- `EXE-R03` An execution can only be restarted when it is terminated and not killed.
- `EXE-R04` Killing an execution cascades a kill event to every child execution not already killed.
- `EXE-R05` A task run state change cascades state to parent task runs, updating attempts when needed.
- `EXE-R06` The state of a task run can only be force-changed on a terminated non-killed execution.
- `EXE-R07` Every state transition appends a timestamped entry to the history list; transitioning to the current state is a logged no-op.
- `EXE-R08` Non-terminated executions have no stored duration; duration is computed from start date to end date only when the end exists.
- `EXE-R09` Flow concurrency limit behavior is QUEUE, CANCEL or FAIL with QUEUE as the default.
- `EXE-R10` A queue limit is only valid when the concurrency behavior is QUEUE; setting it otherwise fails validation.
- `EXE-R11` Under concurrency behavior QUEUE excess executions wait in QUEUED state; CANCEL moves excess executions to CANCELLED and FAIL moves them to FAILED.
- `EXE-R12` The concurrency limit minimum is 1.
- `EXE-R13` Queued executions admit only CANCELLED or FAILED as possible direct transitions when purging concurrency slots.

**Stories:**
- `EXE-UC01` [P1] Operator kills a runaway execution tree (EXE-R04, EXE-R01)
  - Given a running execution with two running child executions, when killed, then each child receives a kill event
  - Given a child already terminated, when the parent is killed, then no event is sent to the terminated child
- `EXE-UC02` [P1] Operator restarts a failed execution (EXE-R03, EXE-R07)
  - Given a FAILED execution, when restarted, then a new RESTARTED history entry is appended
  - Given a KILLED execution, when restart is attempted, then it is rejected
  - Given a RUNNING execution, when restart is attempted, then it is rejected
- `EXE-UC03` [P1] Platform enforces a flow concurrency limit (EXE-R09, EXE-R10, EXE-R11, EXE-R12)
  - Given a limit of 2 with QUEUE behavior, when three executions are submitted, then the third waits in QUEUED
  - Given a limit with CANCEL behavior, when an excess execution arrives, then it ends CANCELLED
  - Given a queueLimit set with FAIL behavior, when validated, then the flow is invalid
- `EXE-UC04` [P2] Reporting computes durations correctly (EXE-R08, EXE-R01)
  - Given a running execution, when duration is requested, then it is absent rather than zero

## retries (RET) - Task retry policies, backoff computation, behaviors and caps.
- **RetryPolicy**: type, max_attempts, max_duration, warning_on_retry, behavior, interval, max_interval, delay_factor
- **TaskRunAttempt**: task_run_id, attempt_number, state, started_at, ended_at
- States TaskRunAttempt: running -> failed -> retrying | exhausted
- `RET-R01` Retry types are constant, exponential and random backoff.
- `RET-R02` A retry policy may cap by maximum attempts, maximum duration or both.
- `RET-R03` When no retry is configured the effective policy is exactly one attempt.
- `RET-R04` Exponential backoff multiplies the base interval by the delay factor raised to attempt minus one, defaulting the factor to 2, and never exceeds the configured maximum interval.
- `RET-R05` Retry behavior is one of RETRY_FAILED_TASK, RETRY_FLOWABLE or CREATE_NEW_EXECUTION, with RETRY_FAILED_TASK as default.
- `RET-R06` The warning-on-retry flag defaults to false and makes retried failures surface as WARNING rather than FAILED.
- `RET-R07` Retried executions pass through RETRYING and RETRIED states, and RETRIED is a terminal state.
- `RET-R08` Constant backoff waits the same interval for every attempt.

**Stories:**
- `RET-UC01` [P1] Author configures exponential retry on a flaky task (RET-R04, RET-R02, RET-R05)
  - Given interval 2s and default factor, when the third attempt is scheduled, then the delay is 8 seconds
  - Given a maxInterval of 30s, when computed delay would exceed it, then the delay is capped at 30 seconds
  - Given both maxAttempts and maxDuration, when either is reached first, then retries stop
- `RET-UC02` [P1] Task without retry config fails immediately (RET-R03, RET-R07)
  - Given no retry block, when the task fails, then the execution goes to FAILED with no RETRYING transition
- `RET-UC03` [P2] Operator chooses new-execution retry semantics (RET-R05)
  - Given CREATE_NEW_EXECUTION behavior, when retries trigger, then each retry is a fresh execution rather than an in-place attempt

## triggers (TRG) - Trigger state storage, disable and re-enable recovery, backfills and definition hashing.
- **TriggerState**: tenant_id, namespace, flow_id, trigger_id, next_evaluation_date, evaluated_at, backfill, disabled, locked, worker_id, flow_revision, definition_hash, execution_id
- **Backfill**: start, end, current_date, paused, inputs, labels, previous_next_execution_date
- States TriggerState: active -> disabled -> reenabled_skipping | reenabled_recovering, with locked while evaluating
- `TRG-R01` Trigger state is keyed by tenant, namespace, flow id and trigger id and carries the next evaluation date plus the flow revision and definition hash it was computed from.
- `TRG-R02` Disabling a realtime trigger already running on a worker sends it a kill signal; the disabled flag alone has no effect on the running instance.
- `TRG-R03` Re-enabling a trigger recomputes the next evaluation date so missed schedules are skipped by default, not backfilled.
- `TRG-R04` Re-enabling with explicit recovery requests resumes the schedule so missed slots are evaluated.
- `TRG-R05` The state records which event id last mutated it, so out-of-order or replayed events do not overwrite newer state.
- `TRG-R06` A trigger state carries an optional backfill with its own current date, pause flag, inputs and labels.
- `TRG-R07` Missed schedule recovery behavior is per trigger one of LAST, NONE or ALL, defaulting per trigger type.
- `TRG-R08` When the trigger definition hash changes, the stored next evaluation date is recomputed from the last evaluation rather than trusted.
- `TRG-R09` The last published revision's trigger definitions drive scheduler state after a flow is deleted, never draft-only triggers.

**Stories:**
- `TRG-UC01` [P1] Operator disables a realtime trigger during maintenance (TRG-R02, TRG-R01)
  - Given a running realtime trigger, when disabled, then a kill signal is sent to its worker instance
  - Given the same trigger already stopped, when disabled, then only the state flag changes
- `TRG-UC02` [P1] Operator re-enables a schedule trigger after downtime (TRG-R03, TRG-R04)
  - Given 5 missed slots during the disabled window, when re-enabled without recovery, then the next evaluation date is the first future slot
  - Given the same window, when re-enabled with recovery requested, then evaluation resumes from the missed period
- `TRG-UC03` [P2] Scheduler reacts to an edited trigger definition (TRG-R08, TRG-R01)
  - Given a stored next evaluation date computed from an older cron expression, when the definition hash differs, then the date is recomputed from the last evaluation

## scheduler (SCH) - Scheduler evaluation of schedulable triggers, missed schedule recovery and next-date computation.
- **SchedulerEvaluation**: trigger_state, evaluation_date, next_evaluation_date, dispatched_execution
- **RecoverMissedSchedules**: mode
- States SchedulerEvaluation: due -> evaluating -> dispatched | skipped | rescheduled
- `SCH-R01` Missed schedule recovery mode LAST moves the next evaluation date to the most recent missed slot when it is after the last known date.
- `SCH-R02` Recovery mode NONE skips all missed slots by seeding the next evaluation computation from now, which also lets schedule conditions like day-of-week apply to the next tick.
- `SCH-R03` Recovery mode ALL keeps the stored schedule so every missed slot is evaluated in sequence.
- `SCH-R04` Recovery evaluation does not run while the trigger state has an active backfill.
- `SCH-R05` When the stored date was computed from a different definition, the scheduler recomputes it from the last evaluation instead of correcting piecemeal.
- `SCH-R06` Updates to the next evaluation date are persisted only when the recomputed date actually differs.
- `SCH-R07` The scheduler operates on its own clock abstraction rather than raw system time.

**Stories:**
- `SCH-UC01` [P1] Scheduler recovers after downtime with LAST recovery (SCH-R01, SCH-R05)
  - Given 5 missed slots and LAST mode, when the scheduler restarts, then only the most recent missed slot becomes the next evaluation date
  - Given no missed slot after the last known date, when evaluated, then the state is unchanged
- `SCH-UC02` [P1] Scheduler skips missed slots with NONE recovery (SCH-R02, SCH-R06)
  - Given missed slots and NONE mode, when evaluated, then the next evaluation date is the first future tick satisfying the schedule conditions
  - Given a recomputed date equal to the stored one, when evaluated, then no write occurs
- `SCH-UC03` [P2] Scheduler does not interfere with running backfills (SCH-R04)
  - Given a trigger state with an active backfill, when recovery evaluation runs, then it is skipped

## Non-functional
- `NF01` Every state transition appends to an immutable history list carrying its timestamp; the same-state transition is rejected as a no-op.
- `NF02` Trigger re-enable recomputes the next evaluation date so missed schedules are not backfilled unless recovery is explicitly requested.
- `NF03` Flow validation evaluates the source as it will run, with governance applied first, so governance-supplied properties keep a flow valid.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 8b72c25 on develop; coverage is partial and centered on flows, executions, retries, triggers and scheduling.
- `A02` Enterprise-edition divergences are noted where the core service is explicitly overridden; EE specifics themselves are out of scope.

## Constraints
- **team**: na: open-source project maintained by Kestra; enterprise features developed separately
- **deadline**: na: rolling upstream releases on the develop branch; no fixed delivery deadline
- **budget_monthly**: na: open-source edition has no service budget
- **infra_allowed**: ['single-node OSS deployment with embedded H2', 'PostgreSQL or MySQL through JDBC configuration modules', 'local filesystem for flow artifacts, logs and worker data', 'Docker image distribution']
- **infra_forbidden**: ['mandatory external message broker in the OSS default topology', 'mandatory managed object storage in the OSS default topology', 'Kubernetes as a runtime requirement (charts are optional packaging)']

## Technical plan
- **backend**: Java 25 + Micronaut 5 modular services (webserver, scheduler, worker, executor, processor)
- **database**: JDBC repository modules: H2 embedded, MySQL and PostgreSQL (jdbc-*)
- **queue**: JDBC-backed queue (queue-jdbc) behind a pluggable queue API
- **storage**: local filesystem storage (storage-local) behind a pluggable storage API
- **ui**: Vue 3 single-page app (ui/)
- **orchestration**: declarative YAML flows validated and compiled to task DAGs; plugins loaded dynamically (FLW-R04)
- **state**: immutable execution history entries and revisioned flow definitions (NF01)
- `D01` Default the OSS edition to JDBC for repository, queue and concurrency state
  - because: one database backs state, queue and limits so self-hosters run without extra infrastructure (constraints.infra_allowed)
  - rejected: a dedicated streaming broker as the mandatory default queue
  - accepted_loss: queue throughput is capped by JDBC polling
  - revisit_when: execution volume outgrows the JDBC queue implementation
- `D02` Version every flow update and recompute topology and triggers asynchronously
  - because: running executions must pin a revision while newer revisions stay editable (FLW-R09, FLW-R12, FLW-R13; NF01)
  - rejected: in-place mutable flow definitions
  - accepted_loss: storage growth per revision and stale-computation guards
  - revisit_when: revision retention needs an explicit pruning policy
- `D03` Record every execution state transition as an immutable history entry
  - because: restarts, kills and audits need a complete timestamped trail (EXE-R07; NF01)
  - rejected: overwrite-only status field on the execution
  - accepted_loss: larger execution payloads
  - revisit_when: history retention becomes a storage cost issue
- `D04` Key trigger state per tenant, namespace, flow and trigger with a definition hash
  - because: scheduler correctness under replays and out-of-order events depends on recorded mutation ids (TRG-R01, TRG-R05)
  - rejected: deriving trigger state from flow source on every tick
  - accepted_loss: an extra state table that must stay consistent with flow revisions
  - revisit_when: trigger types multiply beyond the current set

## Data model
- **Flow**: id: string, namespace: string, tenant_id: string, revision: int, source: string, tasks: list, triggers: list, inputs: json, deleted: boolean, concurrency: json
  - flow_uid -> FlowTopology (one-to-many)
  - flow_id -> Execution (one-to-many)
  - flow_id -> ConcurrencyLimit (one-to-one)
  - flow_id -> TriggerState (one-to-many)
- **FlowTopology**: flow_uid: string, edges: json, computed_at_revision: int
  - flow_uid -> Flow (many-to-one)
- **Execution**: id: string, flow_id: string, namespace: string, tenant_id: string, state: string, task_runs: list, labels: json, inputs: json, trigger: json, kind: string
  - flow_id -> Flow (many-to-one)
  - execution_id -> TaskRun (one-to-many)
  - dispatched_execution -> SchedulerEvaluation (one-to-many)
- **TaskRun**: id: string, execution_id: string, task_id: string, state: string, attempts: int, outputs: json
  - execution_id -> Execution (many-to-one)
  - TaskRun -> TaskRunAttempt (one-to-many)
  - TaskRun -> RetryPolicy (many-to-one)
- **TaskRunAttempt**: task_run_id: string, attempt_number: int, state: string, started_at: timestamp, ended_at: timestamp
  - task_run_id -> TaskRun (many-to-one)
- **ConcurrencyLimit**: flow_id: string, limit: int, behavior: string, queue_limit: int, running_count: int
  - flow_id -> Flow (many-to-one)
- **RetryPolicy**: type: string, max_attempts: int, max_duration: int, warning_on_retry: boolean, behavior: string, interval: int, max_interval: int, delay_factor: float
  - RetryPolicy -> TaskRun (one-to-many)
- **SchedulerEvaluation**: trigger_state: json, evaluation_date: timestamp, next_evaluation_date: timestamp, dispatched_execution: string
  - trigger_state -> TriggerState (many-to-one)
  - dispatched_execution -> Execution (many-to-one)
- **RecoverMissedSchedules**: mode: string
- **TriggerState**: tenant_id: string, namespace: string, flow_id: string, trigger_id: string, next_evaluation_date: timestamp, evaluated_at: timestamp, backfill: json, disabled: boolean, locked: boolean, worker_id: string, flow_revision: int, definition_hash: string, execution_id: string
  - flow_id -> Flow (many-to-one)
  - backfill -> Backfill (one-to-one)
  - execution_id -> Execution (many-to-one)
- **Backfill**: start: timestamp, end: timestamp, current_date: timestamp, paused: boolean, inputs: json, labels: json, previous_next_execution_date: timestamp

## Contracts
- Contract `flow-management-api` [http] flows -> REST API client -> Flow author (FLW-R01, FLW-R02, FLW-R03, FLW-R05, FLW-R09, FLW-R10, FLW-R12)
  - idempotency: every update increments the revision; validation rejects duplicates, cycles and self-recursion (FLW-R06, FLW-R07, FLW-R08, FLW-R09)
- Contract `execution-control-api` [http] executions -> REST API client (EXE-R01, EXE-R02, EXE-R03, EXE-R04, EXE-R06, EXE-R07)
  - idempotency: same-state transitions are logged no-ops; kill cascades only to non-killed children (EXE-R04, EXE-R07)
- Contract `scheduler-dispatch` [queue] scheduler -> executions (SCH-R01, SCH-R02, SCH-R03, SCH-R04, TRG-R01, TRG-R03, TRG-R07)
  - idempotency: trigger state records the last mutating event id so replays do not overwrite newer state (TRG-R05)
  - on_failure: missed evaluations are recovered per trigger via LAST, NONE or ALL modes instead of silent loss (SCH-R01, SCH-R02, SCH-R03)
- Contract `trigger-mutations` [event] triggers -> scheduler (TRG-R02, TRG-R03, TRG-R04, TRG-R05, TRG-R08, TRG-R09)
  - idempotency: definition-hash changes force recomputation of the next evaluation date (TRG-R08)
  - on_failure: re-enabling recomputes next evaluation so missed slots are skipped unless recovery is explicit (TRG-R03, TRG-R04)
- Contract `execution-queue-admission` [queue] flows -> executions (EXE-R09, EXE-R10, EXE-R11, EXE-R12, EXE-R13, FLW-R12)
  - idempotency: queued executions admit only CANCELLED or FAILED transitions when purging concurrency slots (EXE-R13)
  - on_failure: concurrency behavior QUEUE, CANCEL or FAIL bounds excess executions deterministically (EXE-R09, EXE-R10, EXE-R11)
- Contract `task-run-processing` [job] executions -> Worker process (EXE-R05, RET-R01, RET-R02, RET-R03, RET-R04, RET-R05, RET-R06, RET-R07)
  - idempotency: task run state changes cascade to parents and update attempts (EXE-R05)
  - on_failure: retry policies bound attempts by count or duration with constant, exponential or random backoff; warning_on_retry surfaces WARNING (RET-R01, RET-R02, RET-R04, RET-R05, RET-R06)

---
Gate status: OK
