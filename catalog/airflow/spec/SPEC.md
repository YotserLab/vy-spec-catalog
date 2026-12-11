# Spec (generated; do not edit)

**Workflow orchestration platform that schedules Python-defined DAGs of tasks on workers and exposes UI, API and RBAC controls.**  (size L)

**Users:** dag_author: Developer who writes Dag files with tasks, operators, dependencies and schedules; operator: Admin or Op user who triggers, clears, pauses and monitors Dag runs and task instances via the UI or API; viewer: Read-only user who can list Dags, runs and logs without mutating anything; scheduler: Internal component that reads serialized Dag definitions and decides which Dag runs and task instances to create or queue; worker: Internal component that executes task instances and reports state back through the execution API; triggerer: Internal component that evaluates deferred tasks and sensors waiting on external triggers

**Scope:** Dag definition model: DagModel, serialized Dag documents, timetable schedules, catchup, pause state and Dag run creation rules; Task instance lifecycle: states, retries with delay, pools concurrency slots, task dependencies, sensors in reschedule/defer modes and clearing; Scheduler loop: Dag file processing, Dag run and task instance scheduling, parallelism limits, executor queueing, zombie and heartbeat detection; Security: authentication managers, FAB-based RBAC with resource/action permissions, role hierarchy and per-task-instance JWT scoping; Connections, variables and secrets backends: storage, validation, template rendering and secret resolution

**Out of scope:** Provider-specific task implementations (operators, hooks, sensors shipped under providers/); UI rendering details, React application internals and static assets; Prometheus metric definitions beyond the self-monitoring contract; Helm chart and container deployment packaging; SLA miss calculation, lineage graph computation and dead-letter queue internals; Backfill UI and ad-hoc runbook features beyond core Dag run states

## dags (DAG) - Dag definitions and Dag runs: schedule timetables, pause state, catchup, max active runs and tasks, run types and Dag run state computation.
- **DagModel**: dag_id, fileloc, schedule_timetable, is_paused, is_active, max_active_tasks, max_active_runs, description
- **DagRun**: dag_id, run_id, run_type, state, logical_date, data_interval_start, data_interval_end, start_date, end_date
- **SerializedDag**: dag_id, dag_hash, data, created_at
- States DagRun: queued -> running -> success | failed
- States DagModel: active -> paused -> active | draining
- `DAG-R01` A Dag created through parsing is paused by default when the configuration dags_are_paused_at_creation is True, which is the default.
- `DAG-R02` A paused Dag creates no new Dag runs and schedules no task instances; unpausing resumes scheduling from the current timetable.
- `DAG-R03` A Dag run is identified by dag_id plus run_id, where run_id embeds the logical date or a manual/backfill token, and one Dag can hold many concurrent runs.
- `DAG-R04` Concurrent active Dag runs for one Dag are bounded by max_active_runs, defaulting to 16, and Dag-triggered runs are deferred once the limit is reached.
- `DAG-R05` Concurrent running task instances inside one Dag run are bounded by max_active_tasks, defaulting to 16, overridable per Dag.
- `DAG-R06` A timetable computes the next Dag run time and each Dag run covers a data interval from start to end derived from the schedule.
- `DAG-R07` When catchup is disabled only the most recent missed schedule produces a Dag run; with catchup enabled every missed schedule produces one.
- `DAG-R08` A Dag run transitions to success only when every task instance reaches a terminal state other than failed, and to failed when at least one task instance fails.
- `DAG-R09` A manual Dag run is created with run_type manual and its logical date defaults to now; backfill runs are created explicitly by the backfill command.
- `DAG-R10` A Dag file that raises during parsing produces an import error record and no serialized Dag, leaving previously stored serialized content untouched.
- `DAG-R11` An asset-triggered Dag run honors max_active_runs and is deferred when the Dag already has that many active runs.
- `DAG-R12` Dag run types are restricted to scheduled, manual, backfill, asset_triggered, dataset_triggered and task_instance.
- `DAG-R13` Pausing a Dag does not kill running task instances; it only prevents new scheduling until resumed.
- `DAG-R14` Dag ids must be valid identifiers limited to letters, digits, dots, dashes and underscores and must be unique across the deployment.

**Stories:**
- `DAG-UC01` [P1] Dag author defines a scheduled Dag that creates runs on its timetable (DAG-R01, DAG-R06, DAG-R07)
  - Given a parsed Dag file with a timetable, when parsing completes, then a serialized Dag exists and the Dag is paused by default
  - Given an unpaused Dag with catchup disabled, when schedules are missed, then only the latest one produces a Dag run
- `DAG-UC02` [P1] Operator triggers a manual Dag run (DAG-R03, DAG-R09)
  - Given an active Dag, when the operator requests a manual run, then a DagRun with run_type manual is created and starts queuing its tasks
- `DAG-UC03` [P2] Operator pauses a noisy Dag to stop scheduling (DAG-R02, DAG-R13)
  - Given a Dag with queued runs, when the operator pauses it, then no new Dag runs are created and running tasks finish normally
- `DAG-UC04` [P2] System respects run and task concurrency limits (DAG-R04, DAG-R05)
  - Given a Dag at max_active_runs active runs, when a new schedule fires, then the run is deferred until a slot frees
  - Given a Dag run at max_active_tasks running tasks, when a new task becomes schedulable, then it waits for a free slot

## tasks (TSK) - Task instance lifecycle: states, retries with delay, pool slots, dependencies and trigger rules, sensors in reschedule or defer mode, clearing and heartbeats.
- **TaskInstance**: dag_id, task_id, run_id, map_index, try_number, state, pool, queue, priority_weight, max_tries, retry_delay, start_date, end_date, hostname, next_method, next_kwargs
- **Pool**: name, slots, include_deferred, description
- **XCom**: dag_id, task_id, run_id, key, value
- States TaskInstance: none -> scheduled -> queued -> running -> success | failed | skipped | upstream_failed | removed | up_for_retry -> running
- `TSK-R01` A task instance is created with no state and only becomes schedulable after the scheduler evaluates its dependencies and pool capacity.
- `TSK-R02` A task fails into up_for_retry while try_number stays below retries plus one; when retries are exhausted it is marked failed.
- `TSK-R03` A retry waits retry_delay seconds, defaulting to 300, and a global max_task_retry_delay of 86400 seconds bounds the computed delay.
- `TSK-R04` Retry policies can switch between failing immediately, rescheduling like a sensor or retrying with exponential backoff; reschedule leaves try count untouched.
- `TSK-R05` A running task instance occupies one slot of its pool, and a pool with N slots admits at most N concurrent task instances.
- `TSK-R06` A task instance whose pool has no free slot remains scheduled and does not reach the executor until a slot frees.
- `TSK-R07` Pools are named resources with a configurable slot count; the default pool holds all tasks that do not name another pool.
- `TSK-R08` Clearing a task instance resets it to no state and marks its downstream task instances for clearing when they depend on its outcome.
- `TSK-R09` An operator can manually mark a task instance success or failed, and a running instance requested to restart transitions to restarting before requeueing.
- `TSK-R10` A task instance does not run until its upstream dependencies satisfy its trigger rule, which defaults to all_success.
- `TSK-R11` Trigger rules all_done, one_success, none_failed, all_skipped and variants decide which upstream terminal states allow a downstream task to run.
- `TSK-R12` A skipped upstream task causes the downstream task to skip under all_success instead of failing.
- `TSK-R13` A sensor task in reschedule mode sleeps between pokes and returns to up_for_reschedule; in defer mode it becomes deferred and waits on a trigger.
- `TSK-R14` A deferred task instance resumes when its trigger fires or when the triggerer reports a terminal event for it.
- `TSK-R15` A running task instance heartbeats periodically; if the heartbeat exceeds the configured timeout, default 300 seconds, the scheduler marks it failed and reschedules it.

**Stories:**
- `TSK-UC01` [P1] A task runs, fails and retries after the configured delay (TSK-R02, TSK-R03)
  - Given a task with retries 2 and retry_delay 60, when it fails once, then it becomes up_for_retry and runs again after about 60 seconds
  - Given retries exhausted, when the task fails again, then it is marked failed and downstream tasks evaluate their trigger rules
- `TSK-UC02` [P1] A pool limits concurrent heavy tasks (TSK-R05, TSK-R06, TSK-R07)
  - Given a pool with 2 slots and 4 queued tasks, when two start running, then the other two stay scheduled until slots free
- `TSK-UC03` [P1] Operator clears a failed task instance to re-run it and its dependents (TSK-R08, TSK-R10)
  - Given a failed task and a downstream task marked upstream_failed, when the operator clears both, then the upstream re-runs and the downstream re-evaluates its dependencies
- `TSK-UC04` [P2] A sensor waits for an external condition without occupying a worker (TSK-R13, TSK-R14)
  - Given a sensor in defer mode, when the task starts, then it becomes deferred and the triggerer resumes it when the condition fires
- `TSK-UC05` [P2] Scheduler recovers a task whose worker died (TSK-R15)
  - Given a running task instance with no heartbeat beyond the timeout, when the scheduler detects it, then the instance is marked failed and rescheduled

## scheduler (SCH) - Scheduler loop: Dag file parsing and publication, Dag run creation from timetables, task instance scheduling with parallelism and pool limits, executor queueing, heartbeat and zombie recovery.
- **SchedulerJob**: job_id, hostname, latest_heartbeat, state
- **ExecutorQueue**: executor_name, queued_count, running_count
- **DagFileProcessor**: fileloc, last_processed, bundle_name, bundle_version
- States SchedulerJob: starting -> running -> failed
- States DagFileProcessor: idle -> parsing -> publishing -> idle
- `SCH-R01` Each scheduler iteration parses due Dag files, creates due Dag runs, schedules eligible task instances and runs housekeeping in bounded steps.
- `SCH-R02` The scheduler consumes only serialized Dag documents produced by Dag file processors and never executes user Dag code.
- `SCH-R03` Dag file processors run Dag parsing in isolated processes and publish results to the metastore, keeping parse failures away from the scheduler loop.
- `SCH-R04` At most the configured parallelism, defaulting to 32, task instances may be in the running state per scheduler.
- `SCH-R05` The scheduler marks a task instance scheduled only when its dependencies, trigger rule, pool capacity and Dag concurrency limits allow it.
- `SCH-R06` Scheduled task instances are handed to the configured executor, which transitions them to queued and dispatches them to workers.
- `SCH-R07` Local task jobs heartbeat while running; a task instance whose heartbeat exceeds the timeout, default 300 seconds, is failed and rescheduled.
- `SCH-R08` Scheduler and worker jobs publish heartbeats, and a job whose heartbeat goes stale is considered dead and cleaned up.
- `SCH-R09` Task instances in up_for_retry, up_for_reschedule or deferred wait until their due timestamp before the scheduler considers them again.
- `SCH-R10` Schedulers coordinate through row locking on the metastore so concurrent schedulers do not schedule the same task instance twice.
- `SCH-R11` Dag runs in a terminal state are never rescheduled, and task instances removed from the Dag definition are marked removed.
- `SCH-R12` The scheduler exposes self-monitoring metrics covering Dag runs, task instances by state, executor queue depth and pool occupancy.

**Stories:**
- `SCH-UC01` [P1] Scheduler turns a due timetable into queued task instances (SCH-R01, SCH-R02, SCH-R06)
  - Given an unpaused Dag with a due timetable, when the scheduler iterates, then a Dag run is created and its ready task instances reach queued
- `SCH-UC02` [P1] Scheduler recovers work from a dead worker (SCH-R07, SCH-R08)
  - Given a running task whose worker stopped heartbeating, when the timeout passes, then the task instance is failed and eligible for rescheduling
- `SCH-UC03` [P2] Multiple schedulers share scheduling safely (SCH-R10)
  - Given two scheduler processes, when they evaluate the same eligible task instance, then row locking ensures only one schedules it

## security (SEC) - Authentication managers, FAB-based RBAC permissions, role hierarchy, per-task-instance JWT scoping and audit logging.
- **User**: username, email, is_active, roles
- **Role**: name, permissions
- **Permission**: resource, action
- **Team**: name, users
- **Token**: subject, dag_id, task_id, run_id, expiry
- States User: invited -> active -> disabled
- States Token: issued -> valid -> expired | revoked
- `SEC-R01` Authentication is pluggable through auth managers; the bundled simple auth manager stores users in a JSON file with hashed passwords.
- `SEC-R02` Authorization is role-based: a permission is a resource and action pair such as DAGs plus can_edit, and roles bundle permissions.
- `SEC-R03` Dag-scoped permissions use resource names of the form DAG:<dag_id> so a role can grant access to a single Dag.
- `SEC-R04` Built-in roles include Admin with full access, Op with operational rights, Viewer with read-only access, User and Public with minimal access.
- `SEC-R05` Each task execution receives a short-lived JWT scoped to its task instance identity, so a worker cannot impersonate another task.
- `SEC-R06` Workers and the triggerer authenticate to the API server with JWT credentials and never receive direct metadata database credentials.
- `SEC-R07` Menu visibility is a separate menu_access action; seeing a menu entry does not imply permission to mutate its resources.
- `SEC-R08` Authorization is enforced server-side on every API request; the UI only hides controls the user cannot use.
- `SEC-R09` Users belong to teams, and team membership can drive permission assignment for groups of users.
- `SEC-R10` Deactivating a user or revoking a token immediately invalidates its access on subsequent requests.
- `SEC-R11` Sensitive values such as passwords and tokens are never written to logs or error responses.
- `SEC-R12` Audit log records exist for sensitive administrative actions when the audit feature is enabled.

**Stories:**
- `SEC-UC01` [P1] Operator logs in and sees only what their role allows (SEC-R01, SEC-R02, SEC-R04, SEC-R08)
  - Given a Viewer user, when they call the API to edit a Dag, then the request is denied even though the UI hides the button
- `SEC-UC02` [P1] A worker executes a task with a scoped token (SEC-R05, SEC-R06)
  - Given a queued task instance, when the worker claims it, then it receives a JWT limited to that task instance and cannot read another task's data
- `SEC-UC03` [P2] Admin grants access to a single Dag to a team (SEC-R03, SEC-R09)
  - Given a team role with DAG:my_dag can_edit, when a team member opens the API, then they can edit only that Dag

## connections (CON) - Connections, variables and secrets backends: credential storage, templating, secret resolution order, connection testing and masking.
- **Connection**: conn_id, conn_type, host, schema, login, password, port, extra
- **Variable**: key, val, description
- **SecretBackend**: name, backend_type, priority
- States Connection: absent -> configured -> tested -> configured
- States Variable: absent -> set -> updated -> deleted
- `CON-R01` A connection is identified by conn_id plus conn_type and stores host, schema, login, password, port and a free-form extra JSON field.
- `CON-R02` Variable keys are unique case-sensitive strings holding arbitrary string values that tasks render through templating.
- `CON-R03` Secret resolution consults an ordered chain of configured secrets backends, returning the first match for a requested key.
- `CON-R04` Supported secret sources include the metastore, environment variables and provider backends such as vault-style stores.
- `CON-R05` Connection fields and variable values are rendered as Jinja templates at task runtime, not at definition time.
- `CON-R06` Saving a connection in the UI offers a connection test that validates reachability and credentials before persisting.
- `CON-R07` Deleting a connection or variable removes it permanently; there is no soft-delete or recovery path.
- `CON-R08` Sensitive fields such as passwords are masked in API responses and never echoed back in plaintext.
- `CON-R09` A task references a connection or variable by name; a missing reference fails the task when the template renders.
- `CON-R10` Connection extra JSON holds provider-specific options that hooks read at execution time.
- `CON-R11` Variables can be fetched as JSON via templating helpers so tasks can consume structured configuration.

**Stories:**
- `CON-UC01` [P1] Operator stores a database credential as a connection (CON-R01, CON-R06, CON-R08)
  - Given a new postgres connection, when the operator saves it after a successful test, then tasks can resolve it by conn_id and conn_type
- `CON-UC02` [P1] Task renders a variable into its configuration (CON-R02, CON-R05, CON-R09)
  - Given a variable api_url, when a task renders its arguments, then the value is substituted and a missing variable fails the task
- `CON-UC03` [P2] Secrets resolve from an external backend ahead of the metastore (CON-R03, CON-R04)
  - Given a backend chain with an external store first, when a key exists in both, then the external store value wins

## Non-functional
- `NF01` The scheduler bounds concurrent running task instances to the configured parallelism setting, defaulting to 32 per scheduler process.
- `NF02` A task instance that stops heartbeating for longer than the configured zombie detection interval is marked failed so work can be rescheduled.
- `NF03` Each worker or task receives a short-lived JWT token scoped to its task instance ID and cannot reach the metadata database directly.
- `NF04` Dag files are parsed in dedicated Dag processor processes that never touch the scheduler's scheduling loop, keeping user code out of the scheduler.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream apache/airflow at commit d497cdd2b89a9e559ae3840df8f65fbad4debfa6 on branch main (Airflow 3.x architecture).
- `A02` Coverage focuses on airflow-core scheduler/Dag/task-instance/security/connections domains; provider packages and the UI are out of scope.
- `A03` Airflow 3.0 splits execution into scheduler, API server, Dag processor, worker and triggerer components; this spec describes their interactions as verified in code.

## Constraints
- **team**: Apache Airflow community; Apache-2.0 license
- **deadline**: na: ongoing Apache project
- **budget_monthly**: na: open-source Apache project
- **infra_allowed**: ['PostgreSQL or MySQL metadata database (SQLite for local dev only)', 'separate scheduler, API server, dag processor, triggerer and worker processes', 'Celery broker such as Redis or RabbitMQ for the Celery executor', 'object storage or shared volume for task logs']
- **infra_forbidden**: ['executing user Dag code inside the scheduler process', 'workers holding direct metadata database credentials']

## Technical plan
- **language**: Python (Airflow 3.x core in airflow-core)
- **backend**: separate scheduler, API server, dag processor, triggerer and worker components
- **database**: SQLAlchemy metadata DB on PostgreSQL or MySQL; SQLite for local development
- **execution**: executor abstraction; CeleryExecutor over a Redis or RabbitMQ broker, or the local executor
- **security**: FAB-based RBAC plus short-lived per-task-instance JWTs (NF03)
- **config**: connections, variables and secrets resolved through ordered secret backends at render time
- `D01` Dag files are parsed in dedicated Dag processor processes that publish serialized Dag documents
  - because: NF04 keeps arbitrary user code out of the scheduler loop so a bad Dag cannot stall scheduling
  - rejected: parsing Dag files inside the scheduler process
  - accepted_loss: scheduling sees Dags only after the processor publishes them; parse latency adds lag
  - revisit_when: processor throughput becomes the scheduling bottleneck at very large Dag counts
- `D02` Split the system into scheduler, API server, dag processor, triggerer and worker components
  - because: NF03 and NF04 require workers and the triggerer to reach the API with scoped JWTs instead of the metadata database
  - rejected: a single monolithic process holding all roles
  - accepted_loss: more moving parts and JWT plumbing between every component
  - revisit_when: small single-node deployments need a bundled mode
- `D03` Schedulers coordinate through row locking on the metadata database
  - because: SCH-R10 prevents two schedulers from scheduling the same task instance without a dedicated coordination service
  - rejected: a separate leader-election or locking service
  - accepted_loss: the metadata DB is the coordination point and a scaling ceiling
  - revisit_when: multi-scheduler scale-out makes DB row-lock contention measurable
- `D04` Bound concurrency with pools, max_active_runs, max_active_tasks and the scheduler parallelism setting
  - because: NF01 caps running task instances so workers and downstream systems are not flooded
  - rejected: unbounded task execution
  - accepted_loss: tasks wait in scheduled state when slots are exhausted
  - revisit_when: queue wait times exceed task durations in production workloads

## Data model
- **Connection**: conn_id, conn_type, host, schema, login, password, port, extra
- **Variable**: key, val, description
- **SecretBackend**: name, backend_type, priority
- **DagModel**: dag_id, fileloc, schedule_timetable, is_paused, is_active, max_active_tasks, max_active_runs, description
  - dag_id -> SerializedDag (one-to-one)
  - dag_id -> DagRun (one-to-many)
- **DagRun**: dag_id, run_id, run_type, state, logical_date, data_interval_start, data_interval_end, start_date, end_date
  - dag_id -> DagModel (many-to-one)
  - run_id -> TaskInstance (one-to-many)
- **SerializedDag**: dag_id, dag_hash, data, created_at
  - dag_id -> DagModel (many-to-one)
- **SchedulerJob**: job_id, hostname, latest_heartbeat, state
- **ExecutorQueue**: executor_name, queued_count, running_count
- **DagFileProcessor**: fileloc, last_processed, bundle_name, bundle_version
- **User**: username, email, is_active, roles
  - roles -> Role (many-to-many)
- **Role**: name, permissions
  - permissions -> Permission (many-to-many)
- **Permission**: resource, action
- **Team**: name, users
  - users -> User (many-to-many)
- **Token**: subject, dag_id, task_id, run_id, expiry
  - subject -> User (many-to-one)
  - run_id -> TaskInstance (many-to-one)
- **TaskInstance**: dag_id, task_id, run_id, map_index, try_number, state, pool, queue, priority_weight, max_tries, retry_delay, start_date, end_date, hostname, next_method, next_kwargs
  - run_id -> DagRun (many-to-one)
  - pool -> Pool (many-to-one)
  - run_id -> XCom (one-to-many)
- **Pool**: name, slots, include_deferred, description
- **XCom**: dag_id, task_id, run_id, key, value
  - run_id -> TaskInstance (many-to-one)

## Contracts
- Contract `dag_file_processing` [queue] scheduler -> dags (SCH-R03, DAG-R10, DAG-R14)
  - idempotency: each fileloc is parsed once per change; identical Dag content produces the same serialized document
  - on_failure: a Dag file that raises produces an import error record and leaves the previous serialized Dag untouched
- Contract `dag_run_scheduling` [queue] dags -> scheduler (DAG-R02, DAG-R04, DAG-R06, DAG-R07, SCH-R01, SCH-R05)
  - idempotency: the timetable plus run_id uniqueness make run creation idempotent per schedule tick
  - on_failure: paused or over-limit Dags defer run creation; nothing is lost, the next iteration retries
- Contract `task_dispatch` [queue] scheduler -> tasks (SCH-R04, SCH-R06, SCH-R10, TSK-R05, TSK-R15)
  - idempotency: row locking on the metastore prevents two schedulers dispatching the same task instance
  - on_failure: a task instance whose heartbeat exceeds the timeout is marked failed and rescheduled
- Contract `deferred_task_resume` [event] tasks -> scheduler (TSK-R13, TSK-R14, SCH-R09)
  - idempotency: a deferred instance resumes once when its trigger fires or reports a terminal event
  - on_failure: a missed trigger leaves the instance deferred until the triggerer reports again; it never runs twice
- Contract `secret_and_variable_resolution` [http] connections -> tasks (CON-R03, CON-R05, CON-R09, CON-R11)
  - idempotency: resolution is deterministic per key through the ordered backend chain at render time
- Contract `jwt_scoped_execution` [http] security -> tasks -> scheduler (SEC-R05, SEC-R06, SEC-R08, SEC-R10)
  - idempotency: each task gets a fresh short-lived JWT scoped to its task instance; replayed tokens expire

---
Gate status: OK
