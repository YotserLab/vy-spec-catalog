# Spec (generated; do not edit)

**Self-hosted durable-execution server that runs fault-tolerant workflows on task queues, persisting every transition to history so executions survive failures.**  (size L)

**Users:** workflow_developer: Author of workflow and activity code run by workers polling task queues; worker: Client process that polls task queues and executes workflow tasks and activities; cluster_operator: Operator who registers namespaces, manages schedules and administers the server through operator/admin APIs

**Scope:** namespace lifecycle and replication config; workflow execution lifecycle and reuse policies; task queue routing at API level; signals/queries/updates; timers; activities with retry and heartbeat; Temporal Schedules; history event model

**Out of scope:** client SDK internals; matching service partition internals; Nexus and Chasm state machines; multi-cluster replication protocol details; archival and visibility storage engines; server configuration and CLI

## namespaces (NSP) - Namespace registration, lifecycle states, retention validation, search attribute aliases and replication/failover configuration that isolate workflow executions per tenant.
- **Namespace**: id, name, state, description, owner, data, retention_period, history_archival_state, visibility_archival_state, replication_config, config_version
- **NamespaceReplicationConfig**: active_cluster_name, clusters, state, failover_history, cluster_replication_ramps
- **SearchAttribute**: name, type, namespace_alias
- States Namespace: registered -> deprecated | soft_deleted | deleted
- `NSP-R01` RegisterNamespace requires a workflow execution retention period that is a valid duration and not below the configured minimum for the namespace type.
- `NSP-R02` A namespace name must be unique; registering an already existing namespace returns an error.
- `NSP-R03` Namespace lifecycle states are registered, deprecated, deleted and soft_deleted; soft_deleted stops workflow progress without deleting data until the namespace is restored or deleted.
- `NSP-R04` Restoring a soft-deleted namespace returns it to registered state and resumes execution progress.
- `NSP-R05` UpdateNamespace applies changes through a config_version guarded write so concurrent updates conflict instead of silently overwriting.
- `NSP-R06` Changing the replication state of a namespace is only allowed while it is registered or soft_deleted.
- `NSP-R07` Namespace archival configuration is only applied when the cluster is configured for archival; otherwise archival updates are rejected.
- `NSP-R08` Failover history on a namespace replication config keeps only the most recent entries up to a bounded size.
- `NSP-R09` Cluster-level search attributes may be aliased per namespace, and aliases must not collide with existing attribute names.
- `NSP-R10` DescribeNamespace and ListNamespaces resolve cached namespace metadata and refresh stale entries on demand.

**Stories:**
- `NSP-UC01` [P1] Operator registers a new namespace with a retention period (NSP-R01, NSP-R02)
  - Given a new namespace name and a valid retention, when RegisterNamespace is called, then the namespace is stored as registered
  - Given a retention below the configured minimum, when RegisterNamespace is called, then an invalid argument error is returned
  - Given an already registered name, when RegisterNamespace is called, then a namespace-already-exists error is returned
- `NSP-UC02` [P2] Operator updates namespace configuration safely (NSP-R05, NSP-R06, NSP-R07)
  - Given an existing namespace, when UpdateNamespace changes the owner, then the update succeeds and bumps config_version
  - Given a deleted namespace, when UpdateNamespace changes replication state, then the request is rejected
- `NSP-UC03` [P2] Operator soft-deletes and restores a namespace (NSP-R03, NSP-R04)
  - Given a registered namespace, when SoftDeleteNamespace runs, then executions stop progressing but data is kept
  - Given a soft-deleted namespace, when restore runs, then state returns to registered and executions resume
- `NSP-UC04` [P3] Operator inspects replication failover history (NSP-R08)
  - Given repeated failovers recorded on a namespace, when the replication config is read, then only the newest bounded history entries remain

## workflows (WFX) - Workflow execution identity, start policies, lifecycle statuses, timeouts, workflow tasks on task queues, continue-as-new, reset and child workflow parent-close behavior.
- **WorkflowExecution**: namespace, workflow_id, run_id, status, start_time, close_time, history_length, search_attributes
- **WorkflowTask**: task_queue, attempt, scheduled_time, start_to_close_timeout, schedule_to_start_timeout
- **TaskQueue**: name, kind, normal_partition, sticky_partition
- **HistoryEvent**: event_id, event_type, attributes
- States WorkflowExecution: running -> completed | failed | canceled | terminated | timed_out | continued_as_new
- `WFX-R01` Every workflow execution is identified by namespace, workflow_id and run_id, and each run_id is unique within the namespace.
- `WFX-R02` WorkflowIdReusePolicy ALLOW_DUPLICATE always permits a new run, ALLOW_DUPLICATE_FAILED_ONLY only when the previous run closed failed, canceled, timed_out or terminated, and REJECT_DUPLICATE forbids any reuse.
- `WFX-R03` WorkflowIdConflictPolicy decides what happens when a run with the same workflow_id is still running; when left unspecified the default rejects the start.
- `WFX-R04` A workflow execution status is one of running, completed, failed, canceled, terminated, continued_as_new or timed_out, and closed statuses are terminal.
- `WFX-R05` Optional workflow_execution_timeout and workflow_run_timeout bound a run; exceeding them closes the execution as timed_out.
- `WFX-R06` Continue-as-new starts a new run carrying over workflow input and search attributes and records the previous run as continued_as_new.
- `WFX-R07` Workflow tasks are dispatched to a workflow task queue; each attempt has a start_to_close timeout defaulting to 10 seconds and is retried until the maximum attempts limit.
- `WFX-R08` A sticky task queue caches workflow state on a specific worker; when the sticky queue cannot be scheduled the server falls back to the normal task queue.
- `WFX-R09` Workflow history is an append-only event log; every command issued by workflow code (schedule activity, start timer, signal, continue-as-new) is persisted as history events before execution advances.
- `WFX-R10` ResetWorkflowExecution creates a new run that replays history from a chosen base event, optionally retaining pending children when enabled for the namespace.
- `WFX-R11` CancelWorkflowExecution delivers cooperative cancellation that the workflow must acknowledge; TerminateWorkflowExecution closes the run immediately as terminated without cleanup.
- `WFX-R12` Closing a workflow execution emits visibility upserts so list and count queries observe the terminal state.
- `WFX-R13` Child workflows are governed by a parent close policy that decides whether children are abandoned, canceled or terminated when the parent closes.
- `WFX-R14` Upserting search attributes on an execution only accepts attributes registered at cluster or namespace level.

**Stories:**
- `WFX-UC01` [P1] Developer starts a workflow and a worker executes it to completion (WFX-R01, WFX-R04, WFX-R07, WFX-R09)
  - Given a new workflow_id, when StartWorkflowExecution is called, then a running execution with a unique run_id is created
  - Given a workflow task is scheduled, when the worker responds before the timeout, then the next history events are appended and the workflow advances
  - Given the workflow finishes, when the execution closes, then its status is completed and a visibility upsert is emitted
- `WFX-UC02` [P1] Developer controls workflow_id reuse across runs (WFX-R02, WFX-R03)
  - Given a completed workflow_id with ALLOW_DUPLICATE_FAILED_ONLY, when start is called, then the start is rejected
  - Given a failed workflow_id with ALLOW_DUPLICATE_FAILED_ONLY, when start is called, then a new run begins
  - Given a running workflow_id with a conflict policy of terminate-existing, when start is called, then the old run is terminated and the new run starts
- `WFX-UC03` [P2] Long-running workflow continues-as-new to bound history size (WFX-R05, WFX-R06)
  - Given a workflow approaching its history limits, when it calls continue-as-new, then the current run closes as continued_as_new and a new run starts with carried-over input
- `WFX-UC04` [P2] Operator or developer stops a running execution (WFX-R11)
  - Given a running execution, when CancelWorkflowExecution is called, then cancellation is delivered and the run closes as canceled once the workflow acknowledges it
  - Given a running execution, when TerminateWorkflowExecution is called, then the run closes immediately as terminated
- `WFX-UC05` [P3] Developer resets a workflow to an earlier history point (WFX-R10)
  - Given a closed execution, when ResetWorkflowExecution targets a base event, then a new run replays history from that event

## signals (SIG) - Signals, queries and workflow updates delivered to running executions, plus external-workflow operations that target other executions by workflow_id.
- **Signal**: signal_name, input, identity, header
- **Query**: query_type, args
- **WorkflowUpdate**: update_id, name, input, validator_result, outcome
- **ExternalWorkflow**: workflow_id, run_id, first_execution_run_id
- States WorkflowUpdate: pending -> accepted -> completed | rejected
- `SIG-R01` SignalWorkflowExecution delivers a named signal with optional serialized input to a running execution; it becomes a history event only when a workflow task processes it.
- `SIG-R02` Queries are synchronous read-only requests evaluated during a workflow task; they never mutate workflow history.
- `SIG-R03` A query may specify reject conditions controlling whether it fails when the workflow is closed or the run is not current.
- `SIG-R04` Workflow updates combine delivery with validation and a response: the update id correlates the request with its accepted or completed outcome.
- `SIG-R05` SignalWithStartWorkflowExecution atomically starts a new execution when none exists or signals the running one, per its reuse and conflict policies.
- `SIG-R06` UpdateWorkflowExecution may be configured to start the workflow when no execution exists, making the first update part of the initial history.
- `SIG-R07` External workflow operations address another execution by workflow_id and optional run_id, defaulting to the current run.
- `SIG-R08` Signal, query and update names must be non-empty identifiers within the service's length limits.
- `SIG-R09` Signal inputs, query arguments and update payloads are opaque to the server and interpreted only by the worker's data converter.
- `SIG-R10` Signaling, querying or updating a closed or nonexistent workflow fails unless the API used is explicitly a signal-with-start or update-with-start variant.
- `SIG-R11` Signal and update headers carry caller identity metadata used for authorization and tracing without changing delivery semantics.

**Stories:**
- `SIG-UC01` [P1] Client sends a signal to coordinate with a running workflow (SIG-R01, SIG-R08)
  - Given a running execution, when SignalWorkflowExecution delivers 'order-placed' with input, then a signal event is appended to history on the next workflow task
  - Given a closed execution, when a plain signal is sent, then the request fails
- `SIG-UC02` [P1] Client queries workflow state synchronously (SIG-R02, SIG-R03)
  - Given a running execution, when QueryWorkflow asks for 'status', then the workflow task evaluates it and returns the result without appending history events
- `SIG-UC03` [P2] Client performs a workflow update with acceptance and result (SIG-R04, SIG-R09)
  - Given a running execution, when UpdateWorkflowExecution is called, then the validator accepts or rejects it and the outcome is correlated by update_id
- `SIG-UC04` [P2] Client signals or updates a workflow that may not exist yet (SIG-R05, SIG-R06, SIG-R10)
  - Given no running execution, when SignalWithStartWorkflowExecution is called, then a new execution starts and receives the signal
  - Given an existing running execution, when the same call is repeated, then the signal is delivered to the existing run per conflict policy
- `SIG-UC05` [P3] Client operates on a different workflow execution externally (SIG-R07)
  - Given a target workflow_id, when ExternalWorkflowExecutionCancel is called, then cancellation is delivered to that execution's current or specified run

## activities (ACT) - Activity scheduling, task dispatch, timeout hierarchy, retry policy defaults and validation, heartbeat-driven cancellation and at-least-once execution semantics.
- **ActivityTask**: activity_id, activity_type, task_queue, attempt, scheduled_time, timeouts
- **ActivityRetryPolicy**: initial_interval, backoff_coefficient, maximum_interval, maximum_attempts, non_retryable_error_types
- **ActivityHeartbeat**: details, cancel_requested, last_heartbeat_time
- States ActivityTask: scheduled -> started -> completed | failed | canceled | timed_out
- `ACT-R01` Scheduling an activity creates an activity task on a task queue carrying schedule_to_start, schedule_to_close, start_to_close and optional heartbeat timeouts.
- `ACT-R02` schedule_to_close bounds the total activity lifetime including all retries; exceeding schedule_to_start, start_to_close, schedule_to_close or heartbeat timeout marks the attempt timed_out.
- `ACT-R03` The default activity retry policy uses a 1 second initial interval, backoff coefficient 2.0, maximum interval equal to 100 times the initial interval when unset, and unlimited attempts when maximum attempts is unset.
- `ACT-R04` Retry delay grows exponentially from the initial interval by the backoff coefficient and is capped at the maximum interval; error types listed as non-retryable skip retries entirely.
- `ACT-R05` An explicit retry policy is validated at schedule time: backoff coefficient must be at least 1, maximum interval must be at least the initial interval, and maximum attempts must be non-negative.
- `ACT-R06` Workers heartbeat running activities and the server stores heartbeat details and propagates cancellation requests through heartbeat responses.
- `ACT-R07` Activity cancellation is cooperative: the server only learns the worker stopped when it reports the cancellation, and missed heartbeats surface as heartbeat timeouts.
- `ACT-R08` An activity that misses its heartbeat timeout is treated as timed_out and is retried according to the retry policy.
- `ACT-R09` Activity execution is at-least-once: a worker that crashes after completing work may cause the activity to run again, so idempotency is the caller's responsibility.
- `ACT-R10` Activity results and failures are recorded as history events when the worker completes or fails the task; retries are scheduled through activity retry timer events.
- `ACT-R11` Local activities execute inside the workflow worker process without task-queue dispatch and use separate timeout and retry settings.
- `ACT-R12` When maximum attempts is reached or a non-retryable error occurs, the activity execution fails and the failure is reported back through the completing workflow task.

**Stories:**
- `ACT-UC01` [P1] Workflow schedules an activity and a worker executes it (ACT-R01, ACT-R02, ACT-R10)
  - Given a workflow schedules an activity, when a worker polls the activity task queue, then the activity task is dispatched with its timeouts
  - Given a worker finishes the task, when it reports completion, then the result is recorded in history and the workflow task is rescheduled
- `ACT-UC02` [P1] Activity retries after a transient failure (ACT-R03, ACT-R04, ACT-R05)
  - Given an activity with default retry policy fails once, when the failure is retryable, then it is rescheduled after about 1 second with doubled delay on subsequent failures
  - Given an activity fails with a non-retryable error type, when it reports failure, then no retry is scheduled
- `ACT-UC03` [P2] Worker heartbeats a long-running activity and receives cancellation (ACT-R06, ACT-R07, ACT-R08)
  - Given a long activity heartbeats periodically, when the workflow cancels it, then the heartbeat response carries the cancellation request to the worker
  - Given heartbeats stop beyond the heartbeat timeout, when the timeout fires, then the attempt is marked timed_out and retried
- `ACT-UC04` [P3] Workflow uses a local activity for fast operations (ACT-R11)
  - Given a workflow schedules a local activity, when the workflow task runs, then the activity executes in-process without a server task queue dispatch

## schedules (SCH) - Temporal Schedules that trigger workflow starts on interval, cron or calendar specs, with overlap, catch-up and pause policies and observable action results.
- **Schedule**: schedule_id, namespace, spec, action, policies, state, info
- **ScheduleSpec**: intervals, crons, calendars, skip, jitter
- **SchedulePolicies**: overlap_policy, catchup_window
- **ScheduleAction**: start_workflow, workflow_id, task_queue, workflow_type
- **ScheduleActionResult**: scheduled_time, started_time, workflow_id, run_id, status
- States Schedule: active -> paused -> active
- `SCH-R01` A schedule is identified by schedule_id within its namespace and stores a spec, an action and policies.
- `SCH-R02` Schedule spec triggers come from interval, cron expressions or calendar definitions with optional skip rules, jitter and combined specs.
- `SCH-R03` The overlap policy controls behavior when a previously triggered workflow is still running: skip is the default, buffer_one buffers a single pending start, buffer_all buffers every missed start, cancel_other cancels then starts, terminate_other terminates then starts, and allow_all runs concurrent workflows.
- `SCH-R04` With buffer_one at most one start is buffered while a workflow runs; with buffer_all every missed start is buffered to run sequentially after completion.
- `SCH-R05` Missed triggers are replayed only within the catchup window, which defaults to 365 days and has a 10 second minimum.
- `SCH-R06` Pausing a schedule stops new triggers until it is unpaused; pausing does not retroactively change already-buffered behavior beyond the overlap policy.
- `SCH-R07` Each schedule action typically starts a workflow execution and records a result with scheduled time, started time, workflow id and run id.
- `SCH-R08` Schedules support manual trigger and backfill operations that inject action times for a requested range.
- `SCH-R09` Schedule info exposes computed future action times and recent action results for observability.
- `SCH-R10` Updating a schedule replaces spec, action or policies while preserving identity; deleting removes the schedule entirely.

**Stories:**
- `SCH-UC01` [P1] Developer creates a schedule that starts a workflow on a cron expression (SCH-R01, SCH-R02, SCH-R07)
  - Given a schedule with a daily cron spec and a start-workflow action, when the trigger time arrives, then a workflow execution starts and an action result is recorded
  - Given an unpaused schedule, when describe is called, then future action times are returned
- `SCH-UC02` [P1] Developer chooses overlap behavior for overlapping runs (SCH-R03, SCH-R04)
  - Given overlap policy skip and a still-running workflow, when a trigger fires, then no new start is recorded
  - Given overlap policy buffer_one, when two triggers fire while a workflow runs, then at most one start is buffered
  - Given overlap policy allow_all, when triggers fire while a workflow runs, then each starts a concurrent execution
- `SCH-UC03` [P2] Operator pauses a schedule during maintenance (SCH-R06)
  - Given an active schedule, when pause is called, then no new triggers start workflows until unpause
- `SCH-UC04` [P2] Developer backfills missed schedule runs after downtime (SCH-R05, SCH-R08)
  - Given a schedule that missed triggers within the catchup window, when backfill runs, then action times in the requested range are injected
  - Given missed triggers older than the catchup window, when the schedule catches up, then they are skipped and counted as missed
- `SCH-UC05` [P3] Developer inspects recent schedule action results (SCH-R09)
  - Given a schedule that triggered recently, when describe is called, then recent action results with workflow ids and run ids are returned

## Non-functional
- `NF01` A workflow task attempt times out after 10 seconds by default and activity retries start at a 1 second interval with a 2.0 backoff coefficient and unlimited attempts when unset.
- `NF02` Every workflow state transition is appended to an event-sourced history persisted by the server, so an execution can resume on any worker after a crash.
- `NF03` Closed workflow executions appear in visibility listings only after a visibility upsert is applied, making closed-workflow queries eventually consistent.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream temporalio/temporal at commit 36a71296ac4c55213ed1db510115172ffcc4f5b2 on branch main; coverage is partial.
- `A02` Client SDK protocol details such as poller and heartbeater loops are out of scope; only server-observable contracts are specified.
- `A03` Multi-cluster replication and failover are described at the namespace configuration level; the replication transport itself is out of scope.

## Constraints
- **team**: na: upstream open-source project (temporalio/temporal) maintained by Temporal Technologies; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development on main
- **budget_monthly**: na: no budget; self-hosted server with pluggable persistence chosen by the operator
- **infra_allowed**: ['kubernetes via helm charts', 'docker-compose', 'cassandra', 'postgresql', 'mysql', 'sqlite', 'elasticsearch', 'opensearch', 'grpc frontend api']
- **infra_forbidden**: ['proprietary hosted-only services', 'temporal cloud dependency']

## Technical plan
- **language**: Go server (temporalio/temporal) implementing the temporal.api protobuf contract; clients are SDKs in any language
- **api**: gRPC frontend service exposing StartWorkflowExecution, Signal, Query, Update and admin/operator APIs
- **roles**: separate Go services frontend, history, matching and worker sharing one persistence layer (service/)
- **history_store**: append-only history persisted per run via the persistence layer; pluggable backends SQL (postgres/mysql/sqlite), Cassandra and NoSQL (WFX-R09, NF02)
- **visibility**: standard visibility from SQL/Cassandra and advanced visibility via Elasticsearch/OpenSearch with eventually consistent upserts (NF03, WFX-R12)
- **task_queues**: matching service dispatches workflow and activity tasks to pollers; sticky queues cached per worker (WFX-R07, WFX-R08)
- **deployment**: Helm charts and docker-compose; single-process dev mode via temporal server start-dev
- `D01` Every workflow state transition is appended to an immutable history event log and executions resume by replaying it
  - because: durable execution requires surviving worker and server crashes without losing progress (WFX-R09, NF02)
  - rejected: keeping workflow state only in worker memory or a mutable row
  - accepted_loss: history grows unboundedly; long runs need continue-as-new to bound it
  - revisit_when: history size makes replay latency unacceptable
- `D02` Task dispatch is centralized in a matching service with normal and sticky task-queue partitions
  - because: workflow-task latency (10s default timeout, NF01) needs sticky caching of workflow state on one worker with fallback to the normal queue (WFX-R07, WFX-R08)
  - rejected: letting workers discover each other directly
  - accepted_loss: an extra service hop on every task dispatch
  - revisit_when: dispatch latency dominates workflow throughput
- `D03` Closed-workflow visibility is updated through upserts and is eventually consistent
  - because: list and count queries must not block on history writes; upserts keep search indexes decoupled from execution (WFX-R12, NF03)
  - rejected: synchronously indexing every history event
  - accepted_loss: closed workflows appear in listings only after the upsert lands
  - revisit_when: users demand read-your-writes consistency on closed runs
- `D04` Persistence is pluggable across SQL, Cassandra and NoSQL stores behind one persistence interface
  - because: self-hosted deployments differ in datastore choice and the constraints allow cassandra, postgresql, mysql and sqlite (constraints.infra_allowed)
  - rejected: committing to a single datastore
  - accepted_loss: every persistence feature must be implemented per backend
  - revisit_when: a backend falls behind on a required feature

## Data model
- **WorkflowExecution**: namespace, workflow_id, run_id, status, start_time, close_time, history_length, search_attributes
  - namespace -> Namespace (many-to-one)
  - run_id -> HistoryEvent (one-to-many)
  - run_id -> WorkflowTask (one-to-many)
  - task_queue -> TaskQueue (many-to-one)
  - search_attributes -> SearchAttribute (many-to-many)
- **WorkflowTask**: task_queue, attempt, scheduled_time, start_to_close_timeout, schedule_to_start_timeout
  - task_queue -> TaskQueue (many-to-one)
  - run_id -> WorkflowExecution (many-to-one)
- **TaskQueue**: name, kind, normal_partition, sticky_partition
  - name -> WorkflowTask (one-to-many)
  - name -> ActivityTask (one-to-many)
- **HistoryEvent**: event_id, event_type, attributes
  - run_id -> WorkflowExecution (many-to-one)
- **Signal**: signal_name, input, identity, header
  - run_id -> WorkflowExecution (many-to-one)
- **Query**: query_type, args
  - run_id -> WorkflowExecution (many-to-one)
- **WorkflowUpdate**: update_id, name, input, validator_result, outcome
  - run_id -> WorkflowExecution (many-to-one)
  - update_id -> HistoryEvent (many-to-one)
- **ExternalWorkflow**: workflow_id, run_id, first_execution_run_id
  - workflow_id -> WorkflowExecution (many-to-one)
- **ActivityTask**: activity_id, activity_type, task_queue, attempt, scheduled_time, timeouts
  - task_queue -> TaskQueue (many-to-one)
  - run_id -> WorkflowExecution (many-to-one)
  - timeouts -> ActivityRetryPolicy (many-to-one)
  - activity_id -> ActivityHeartbeat (one-to-one)
- **ActivityRetryPolicy**: initial_interval, backoff_coefficient, maximum_interval, maximum_attempts, non_retryable_error_types
  - timeouts -> ActivityTask (one-to-many)
- **ActivityHeartbeat**: details, cancel_requested, last_heartbeat_time
  - activity_id -> ActivityTask (one-to-one)
- **Namespace**: id, name, state, description, owner, data, retention_period, history_archival_state, visibility_archival_state, replication_config, config_version
  - replication_config -> NamespaceReplicationConfig (one-to-one)
  - id -> SearchAttribute (one-to-many)
  - namespace -> WorkflowExecution (one-to-many)
  - namespace -> Schedule (one-to-many)
- **NamespaceReplicationConfig**: active_cluster_name, clusters, state, failover_history, cluster_replication_ramps
  - namespace -> Namespace (one-to-one)
- **SearchAttribute**: name, type, namespace_alias
  - namespace_alias -> Namespace (many-to-one)
  - name -> WorkflowExecution (many-to-many)
- **Schedule**: schedule_id, namespace, spec, action, policies, state, info
  - namespace -> Namespace (many-to-one)
  - spec -> ScheduleSpec (one-to-one)
  - policies -> SchedulePolicies (one-to-one)
  - action -> ScheduleAction (one-to-one)
  - schedule_id -> ScheduleActionResult (one-to-many)
  - workflow_id -> WorkflowExecution (one-to-many)
- **ScheduleSpec**: intervals, crons, calendars, skip, jitter
  - spec -> Schedule (one-to-one)
- **SchedulePolicies**: overlap_policy, catchup_window
  - policies -> Schedule (one-to-one)
- **ScheduleAction**: start_workflow, workflow_id, task_queue, workflow_type
  - action -> Schedule (one-to-one)
  - task_queue -> TaskQueue (many-to-one)
  - workflow_id -> WorkflowExecution (one-to-many)
- **ScheduleActionResult**: scheduled_time, started_time, workflow_id, run_id, status
  - schedule_id -> Schedule (many-to-one)
  - run_id -> WorkflowExecution (many-to-one)

## Contracts
- Contract `workflow_lifecycle_api` [http] sdk_clients -> workflows (WFX-R01, WFX-R02, WFX-R03, WFX-R04, WFX-R05, WFX-R06, SIG-R05, SIG-R06)
  - idempotency: StartWorkflowExecution is idempotent per workflow_id under the configured reuse/conflict policies (WFX-R02, WFX-R03, SIG-R05)
- Contract `task_dispatch` [queue] workflows -> worker_poller (WFX-R07, WFX-R08, ACT-R01, ACT-R02, ACT-R08)
  - idempotency: task attempts are leased; a crashed worker's attempt times out and is retried (WFX-R07, ACT-R02)
  - on_failure: missed heartbeats and timeouts mark the attempt timed_out and the retry policy reschedules it (ACT-R02, ACT-R08)
- Contract `activity_execution` [queue] activities -> worker_poller (ACT-R01, ACT-R03, ACT-R04, ACT-R05, ACT-R09, ACT-R12)
  - idempotency: activity execution is at-least-once; callers must make activities idempotent (ACT-R09)
  - on_failure: retry policy reschedules failures with exponential backoff until maximum attempts or a non-retryable error fails the activity (ACT-R03, ACT-R04, ACT-R12)
- Contract `signal_query_update` [http] sdk_clients -> signals (SIG-R01, SIG-R02, SIG-R03, SIG-R04, SIG-R07, SIG-R08, SIG-R10)
  - idempotency: queries are read-only; signals and updates append history events only when processed by a workflow task (SIG-R01, SIG-R02)
- Contract `namespace_admin` [http] operators -> namespaces (NSP-R01, NSP-R02, NSP-R03, NSP-R04, NSP-R05, NSP-R06, NSP-R09)
  - idempotency: namespace updates use config_version guarded writes so concurrent updates conflict instead of overwriting (NSP-R05)
- Contract `schedule_triggers` [job] schedules -> workflows (SCH-R01, SCH-R02, SCH-R03, SCH-R04, SCH-R05, SCH-R07, SCH-R08)
  - idempotency: each trigger is keyed by scheduled_time; buffered starts run once per recorded action time (SCH-R04, SCH-R05)
  - on_failure: missed triggers replay only inside the catchup window; overlap policy decides skip/buffer/cancel/terminate for running workflows (SCH-R03, SCH-R05)

---
Gate status: OK
