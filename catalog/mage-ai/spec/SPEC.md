# Spec (generated; do not edit)

**Data pipeline platform where engineers author pipelines as files of executable blocks and triggers launch runs through a managed scheduler.**  (size L)

**Users:** engineer: Data engineer who authors pipelines as code blocks, variables and triggers inside a Mage project repository; operator: Person who launches runs, creates backfills, cancels runs and inspects block-level logs and metrics through the UI or API; api_client: External system calling API triggers or reading run status with OAuth tokens; admin: Administrator who manages users, roles, projects and secrets; scheduler_daemon: Internal loop that evaluates active triggers each cycle and enqueues pipeline runs within concurrency limits

**Scope:** pipeline definition as files (metadata, blocks, variables, triggers) with DAG validation and block typing; block execution model: upstream gating, conditional blocks, dynamic blocks, retries and executors; pipeline run and block run lifecycle statuses, failure propagation and crash recovery; trigger definitions (time cron, API, event) with schedule settings, SLA and landing-time scheduling; backfills that fan out pipeline runs across execution-date intervals; users, roles, permissions, projects, OAuth tokens, secrets and authentication providers; pipeline/global variables, block outputs and shared content versioning

**Out of scope:** Mage Cloud and project-platform remote orchestration backend internals; Frontend SPA (React) rendering, websockets and notebook UX; Individual data integration connectors, dbt/Spark/R executor internals and LSP/autocomplete; Kubernetes/Docker deployment manifests and cluster autoscaling; Streaming pipeline windowing internals and event-matcher DSL details beyond trigger contract; Usage statistics reporting and telemetry endpoints

## pipelines (PIP) - Pipelines defined as project files of typed blocks with an upstream/downstream DAG, executors and pipeline typing.
- **Pipeline**: uuid, type, blocks_by_uuid, variables, triggers, repo_path
- **Block**: uuid, type, upstream_blocks, downstream_blocks, conditional_blocks, settings, retry_config
- **PipelineFile**: metadata_yaml, block_files, variables_dir, triggers_yaml
- States Pipeline: no_schedules -> inactive -> active
- `PIP-R01` A pipeline is a directory of files under the project pipelines folder containing a metadata file, block code files, variables and a triggers file.
- `PIP-R02` Each block has a unique uuid within the pipeline and a type such as data_loader, transformer, data_exporter, dbt, conditional, callback, hook or sensor.
- `PIP-R03` Blocks reference upstream and downstream blocks by uuid, forming a directed graph; the pipeline is invalid when the graph contains a cycle.
- `PIP-R04` Validation also rejects duplicate block uuids across all block configs of a pipeline.
- `PIP-R05` Conditional blocks attach to a target block and gate its execution; when any condition is false the block and its downstream blocks are skipped as condition_failed.
- `PIP-R06` Dynamic blocks replicate themselves per upstream output, producing child block runs for each upstream variable.
- `PIP-R07` The pipeline type is derived from its blocks and executor, classifying it as python, pyspark, integration, streaming, databricks or execution_framework.
- `PIP-R08` The executor type decides where blocks run, defaulting to local_python with remote executors such as k8s, ecs or gcp_cloud_run available.
- `PIP-R09` A pipeline's derived status is active when at least one trigger is active, inactive when all triggers are inactive, and no_schedules when it has no triggers.
- `PIP-R10` Block settings carry per-block timeout and retry configuration that merges with repo-level defaults at execution time.
- `PIP-R11` Pipeline content is versioned through git when the project enables version control, so pipeline files are ordinary repository files.

**Stories:**
- `PIP-UC01` [P1] Engineer builds a pipeline by chaining typed blocks (PIP-R01, PIP-R02, PIP-R03)
  - Given a pipeline with a data_loader block feeding a transformer feeding a data_exporter, when validated, then the DAG has no cycles and each block keeps its type
- `PIP-UC02` [P1] Invalid pipeline with a cycle is rejected (PIP-R03, PIP-R04)
  - Given blocks A and B referencing each other as upstream, when the pipeline is validated, then an InvalidPipelineError reports the cycle
  - Given two blocks sharing one uuid, when the pipeline is validated, then a duplicate uuid error is raised
- `PIP-UC03` [P2] Conditional block gates downstream execution (PIP-R05)
  - Given a transformer with a conditional block returning false, when the pipeline runs, then the block run and downstream runs end as condition_failed without executing code

## runs (RUN) - Pipeline runs and block runs with status lifecycle, upstream-gated scheduling, failure propagation, retries, timeouts and crash recovery.
- **PipelineRun**: id, pipeline_uuid, pipeline_schedule_id, execution_date, status, variables, metrics, backfill_id
- **BlockRun**: id, pipeline_run_id, block_uuid, status, started_at, completed_at, metrics
- **RetryConfig**: retries, delay, max_delay, exponential_backoff
- **Job**: job_type, block_run_id, process
- States PipelineRun: initial -> running -> completed | failed | cancelled
- States BlockRun: initial -> queued -> running -> completed | failed | cancelled | upstream_failed | condition_failed
- `RUN-R01` A pipeline run starts in initial status, moves to running when the scheduler starts it, and ends in completed, failed or cancelled.
- `RUN-R02` Each block of a pipeline run gets a block run starting in initial; the scheduler queues it and it transitions through running to a terminal status.
- `RUN-R03` A block run becomes executable only when every upstream block run has completed, enforcing topological order.
- `RUN-R04` When a block run fails and the run does not allow blocks to fail, the pipeline run is marked failed and downstream block runs become upstream_failed.
- `RUN-R05` With the allow_blocks_to_fail setting, a pipeline run completes even when some block runs failed, and only non-dependent blocks keep executing.
- `RUN-R06` When a conditional evaluates false, the block run and all downstream block runs are marked condition_failed without executing their code.
- `RUN-R07` Retryable block executions retry according to the merged repo and block retry config with configurable delay and exponential backoff.
- `RUN-R08` A schedule-level timeout marks the pipeline run with the configured timeout status or failed once elapsed time exceeds it.
- `RUN-R09` A block-level timeout fails the individual block run when its execution exceeds the configured seconds.
- `RUN-R10` A running or queued block run whose job process no longer exists is reset to initial and rescheduled, recovering from crashes.
- `RUN-R11` Retrying a pipeline run creates a new run copying its variables, execution date and event variables, linked to the same schedule.
- `RUN-R12` Block run concurrency is capped by the configured block run limit, counting queued and running block runs of the same run.
- `RUN-R13` A heartbeat monitors pipeline runs and can fail a run when memory usage exceeds the configured maximum on the local executor.

**Stories:**
- `RUN-UC01` [P1] Pipeline run executes blocks in dependency order (RUN-R01, RUN-R02, RUN-R03)
  - Given a run with loader -> transformer -> exporter, when scheduled, then each block run executes only after its upstream completed
- `RUN-UC02` [P1] Failed block fails the run and marks downstream upstream_failed (RUN-R04)
  - Given a transformer block run fails, when the scheduler evaluates, then the pipeline run becomes failed and dependent block runs become upstream_failed
- `RUN-UC03` [P1] Block retries before failing (RUN-R07)
  - Given a retryable block with retries 2 that fails twice then succeeds, when executed, then the block run completes after retries
- `RUN-UC04` [P2] Crash recovery reschedules orphaned block runs (RUN-R10)
  - Given a block run stuck in running with no live job, when the scheduler loops, then it is reset to initial and queued again
- `RUN-UC05` [P2] allow_blocks_to_fail completes the run despite failures (RUN-R05)
  - Given allow_blocks_to_fail enabled and one block failed, when all remaining blocks finish, then the pipeline run completes

## triggers (TRG) - Triggers that launch pipeline runs on time schedules, API calls or events, with status, variables, SLA and concurrency settings.
- **Trigger**: name, pipeline_uuid, schedule_type, schedule_interval, status, start_time, variables, sla, settings
- **PipelineSchedule**: id, trigger_config, status, last_enabled_at, token
- **ScheduleSettings**: skip_if_previous_running, allow_blocks_to_fail, create_initial_pipeline_run, landing_time_enabled, pipeline_run_limit, timeout, timeout_status
- States PipelineSchedule: inactive -> active -> inactive
- `TRG-R01` A trigger binds a pipeline to a schedule type of time, api or event and carries name, interval, status, variables, sla and settings.
- `TRG-R02` Triggers are defined in the pipeline's triggers file and mirrored into pipeline schedules; new or changed triggers sync between code and storage.
- `TRG-R03` A trigger defaults to inactive status; only active triggers are evaluated by the scheduler loop.
- `TRG-R04` Time triggers accept preset intervals such as once, hourly, daily, weekly, monthly and always_on, or a custom cron expression evaluated with croniter.
- `TRG-R05` A once trigger schedules a single pipeline run and deactivates the schedule when that run completes.
- `TRG-R06` An always_on trigger relaunches the pipeline whenever the last pipeline run is no longer running or initial.
- `TRG-R07` Enabling a trigger with create_initial_pipeline_run disabled skips execution dates earlier than last_enabled_at to avoid backfilling history.
- `TRG-R08` With landing_time_enabled, the schedule targets a predicted completion time derived from recent run durations instead of the cron fire time.
- `TRG-R09` skip_if_previous_running cancels a newly created run when a previous run of the same schedule is still initial or running.
- `TRG-R10` Each trigger may cap concurrent pipeline runs via pipeline_run_limit, and a global limit caps total active runs across triggers.
- `TRG-R11` When a run limit is reached and the configured action is skip, excess created runs are cancelled instead of started.
- `TRG-R12` API triggers expose a token-authenticated endpoint that creates a pipeline run with caller-supplied variables.
- `TRG-R13` Event triggers react to external events such as global data product updates, launching runs through the same pipeline run path.
- `TRG-R14` The SLA check compares each active run's elapsed time against the trigger's sla seconds and marks passed_sla while notifying through the configured sender.

**Stories:**
- `TRG-UC01` [P1] Engineer defines a daily cron trigger for a pipeline (TRG-R01, TRG-R03, TRG-R04, TRG-R10)
  - Given an active time trigger with interval @daily, when the scheduler loop runs after the cron boundary, then a pipeline run is created and started within the run limit
- `TRG-UC02` [P1] API trigger launches a run with variables (TRG-R12)
  - Given an API trigger with a token, when an authenticated request arrives with variables, then a pipeline run is created carrying those variables
- `TRG-UC03` [P2] skip_if_previous_running prevents overlap (TRG-R09)
  - Given a previous run still running, when the next tick fires, then the new run is created and immediately cancelled with a skip message
- `TRG-UC04` [P2] SLA breach is recorded and notified (TRG-R14)
  - Given a trigger with sla 3600 and a run older than that, when check_sla runs, then passed_sla is set and a notification is sent once

## backfills (BCK) - Backfills that fan out one pipeline run per interval across a start-end datetime range and aggregate their completion status.
- **Backfill**: id, pipeline_uuid, pipeline_schedule_id, name, interval_type, interval_units, start_datetime, end_datetime, status
- **BackfillRun**: pipeline_run, execution_date, backfill_id
- States Backfill: initial -> running -> completed | failed | cancelled
- `BCK-R01` A backfill targets a pipeline schedule and defines an interval type (second through year or custom) with interval units plus a start and end datetime.
- `BCK-R02` The backfill generates one pipeline run per interval step between start and end, each carrying its own execution date.
- `BCK-R03` A backfill starts in initial status and moves to running once its first pipeline run begins executing.
- `BCK-R04` The backfill completes only when the latest pipeline run of every execution date finished successfully.
- `BCK-R05` If any of the latest pipeline runs across execution dates failed, the backfill is marked failed.
- `BCK-R06` Pipeline runs created by earlier failed backfill attempts are excluded when evaluating completion, so a retried backfill only considers fresh runs.
- `BCK-R07` When a backfill completes, its pipeline schedule is deactivated so no new scheduled runs are created.
- `BCK-R08` Cancelling a backfill marks it cancelled and stops further scheduling of its remaining interval runs.
- `BCK-R09` Backfill pipeline runs inherit the schedule's variables and settings, including skip_if_previous_running and timeout behavior.
- `BCK-R10` A backfill may optionally target a single block uuid, limiting reruns to that block's execution date range.

**Stories:**
- `BCK-UC01` [P1] Operator backfills hourly runs for a past week (BCK-R01, BCK-R02, BCK-R04)
  - Given a backfill with interval hour over 7 days, when launched, then 168 pipeline runs are created one per hour and the backfill completes when all succeed
- `BCK-UC02` [P2] Failed backfill run fails the backfill (BCK-R05, BCK-R06)
  - Given one execution date whose latest run failed, when evaluated, then the backfill is marked failed
  - Given a retried backfill, when evaluated, then runs from the failed attempt no longer count
- `BCK-UC03` [P2] Backfill completion deactivates the schedule (BCK-R07)
  - Given a backfill that completes, when status updates, then the pipeline schedule becomes inactive

## access (ACC) - Users, roles and permissions, projects, OAuth2 tokens, password and LDAP authentication, and repo-scoped secrets.
- **User**: id, username, email, password_hash, password_salt, roles, preferences
- **Role**: id, name, entity, entity_id, permissions
- **Permission**: entity, entity_id, access_level
- **UserProject**: user_id, project
- **Oauth2AccessToken**: token, user, expires, application
- **Secret**: name, value, repo_name, key_uuid
- States User: registered -> active -> deactivated
- `ACC-R01` A user registers with a unique username and a unique email validated against a format regex; duplicate or invalid values are rejected.
- `ACC-R02` Passwords are stored as a bcrypt hash plus salt, never in plain text, and verification recomputes the hash with the stored salt.
- `ACC-R03` Default roles Owner, Admin, Editor and Viewer are created per entity scope and map to ordered permission access levels.
- `ACC-R04` Permissions are granted to roles per entity and entity id, and a user's effective access is the highest level across their roles.
- `ACC-R05` A user belongs to projects through user-project links, and project-scoped resources check access against the active project.
- `ACC-R06` OAuth2 applications belong to a user and issued access tokens are encoded with an expiry and resolved back to the user for API calls.
- `ACC-R07` LDAP authentication verifies username and password against an external directory when the LDAP provider is enabled.
- `ACC-R08` Secrets are stored per repository and optional key uuid with a uniqueness constraint on name plus key, keeping credentials out of pipeline code.
- `ACC-R09` API operations check the caller's role permissions per entity before executing, enforced in backend policies rather than the UI.

**Stories:**
- `ACC-UC01` [P1] User signs in with username and password (ACC-R01, ACC-R02)
  - Given a registered user, when correct credentials are submitted, then a session or token is issued
  - Given a wrong password, when submitted, then authentication fails
- `ACC-UC02` [P1] Role permissions gate API operations (ACC-R03, ACC-R04, ACC-R09)
  - Given a Viewer-role user, when calling a delete operation, then the backend policy rejects it
- `ACC-UC03` [P2] API client authenticates with OAuth2 token (ACC-R06)
  - Given a valid unexpired access token, when calling the API, then the request is authorized as its owning user
- `ACC-UC04` [P2] Secret value resolved at runtime without code exposure (ACC-R08)
  - Given a secret named db_password in the repo, when a block reads it, then the stored value is returned without appearing in pipeline files

## variables (VAR) - Variables that carry block outputs and configuration between blocks and pipelines, including global variables, remote sync and global data products.
- **Variable**: key, pipeline_uuid, block_uuid, data, metadata, variable_type
- **GlobalVariable**: key, value, project
- **GlobalDataProduct**: uuid, producer_pipeline, consumers, latest_data
- States Variable: written -> stored -> read | deleted
- `VAR-R01` Each block's outputs are stored as named variables scoped to the pipeline and block, and downstream blocks read upstream outputs through them.
- `VAR-R02` Global variables are shared across all pipelines of a project and stored together with the project code.
- `VAR-R03` Pipeline variables are declared in the pipeline's variables directory and can be overridden per run without changing the stored values.
- `VAR-R04` Variable values are typed when written and serialized through a data manager, supporting tabular formats such as parquet and csv plus plain objects.
- `VAR-R05` Remote variables are synced to configured remote storage so runs executing off-box read the same variable values.
- `VAR-R06` Deleting a pipeline cleans up the variables stored for that pipeline.
- `VAR-R07` Global data product blocks publish shared datasets that other pipelines consume, and updates can trigger consumer pipelines.
- `VAR-R08` Variables passed when launching a run apply only to that run and take precedence over stored pipeline variables.

**Stories:**
- `VAR-UC01` [P1] Downstream block reads upstream block output (VAR-R01)
  - Given a transformer block that outputs df, when a downstream block runs, then it reads the stored df variable
- `VAR-UC02` [P1] Run-specific variable overrides stored value (VAR-R03, VAR-R08)
  - Given a pipeline variable start_date, when a run launches with start_date override, then only that run sees the override
- `VAR-UC03` [P2] Global data product triggers consumer pipeline (VAR-R07)
  - Given a pipeline producing a global data product consumed by another pipeline, when the product updates, then the consumer pipeline's trigger can launch a run

## Non-functional
- `NF01` The scheduler loop evaluates active triggers sequentially under per-schedule locks and enforces per-trigger and global pipeline run concurrency quotas before starting runs.
- `NF02` Block runs are dispatched through a job manager that recovers crashed jobs by resetting orphaned running or queued block runs back to initial and rescheduling them.
- `NF03` Pipeline run creation is idempotent per schedule and execution date when prevent_duplicates is set, so a scheduler loop retry never double-launches a run.
- `NF04` Conditional blocks short-circuit execution: when any condition evaluates false the block run and its downstream block runs are marked condition_failed without executing code.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream mage-ai/mage-ai at commit 06ace39fc2db6726a02bb09b342042f30e05a559 on branch master, focusing on orchestration, data_preparation models and authentication.
- `A02` Coverage is partial: project-platform cloud mode, frontend behavior and individual integration connectors are out of scope; dual code paths are described at the contract level.
- `A03` Authentication is optional and disabled by default in self-hosted deployments; rules describe the model when enabled.

## Constraints
- **team**: na: small open-source community project maintained by the Mage team and external contributors
- **deadline**: na: continuous upstream development with rolling releases, no fixed delivery deadline
- **budget_monthly**: na: self-hosted open-source project without dedicated infrastructure budget
- **infra_allowed**: ['PostgreSQL as metadata store', 'Redis as optional queue/cache backend', 'Docker containers and Jupyter kernels', 'Spark executors for heavy transforms']
- **infra_forbidden**: ['Kubernetes as a hard runtime requirement', 'Kafka as a required message bus', 'Proprietary Mage Cloud services as a dependency']

## Technical plan
- **backend**: Python server exposing the REST API plus Jupyter kernel executors that run block code
- **frontend**: React SPA served by the backend (frontend internals out of spec scope)
- **database**: PostgreSQL as system of record for pipelines, runs, triggers, users and secrets
- **queue**: in-process job queue by default; Redis-backed distributed queue as optional backend
- **scheduling**: in-process scheduler daemon evaluating active triggers each cycle under per-schedule locks
- **deployment**: Docker images (mage/data, mage/data_spark) orchestrated by docker-compose
- `D01` Pipelines are plain files (metadata YAML, block Python, variables dir, triggers YAML) inside a git-tracked project repository.
  - because: PIP-R01 and PIP-R11 make pipelines versionable, reviewable code rather than rows editable only in an admin UI.
  - rejected: Database-only pipeline definitions managed through a visual editor.
  - accepted_loss: Pipeline changes require code edits and deployment, not click-only authoring.
  - revisit_when: Non-technical users need to author or edit pipelines without git access.
- `D02` PostgreSQL stores all orchestration state (pipelines, runs, block runs, triggers, users, secrets).
  - because: Run lifecycle and concurrency quotas (RUN-R01, TRG-R10) need ACID transactions, and JSONB holds block graphs and variables.
  - rejected: File-only state or a document database without transactional guarantees.
  - accepted_loss: Every deployment requires a running database even for small projects.
  - revisit_when: Single-file or edge deployment becomes a primary target.
- `D03` Block runs dispatch through an in-process queue by default, with a Redis/Celery queue enabled only when REDIS_URL is set.
  - because: QueueConfig defaults to PROCESS, so local runs need no broker while distributed execution stays available.
  - rejected: Always-on message broker as a hard dependency.
  - accepted_loss: The default mode cannot spread block execution across hosts.
  - revisit_when: Multi-host block execution becomes a common requirement.
- `D04` A single scheduler loop evaluates active triggers sequentially under per-schedule locks and enforces global and per-trigger run quotas.
  - because: NF01 serializes evaluation so quota checks and skip_if_previous_running behave deterministically.
  - rejected: Distributed scheduler with leader election across many nodes.
  - accepted_loss: Trigger evaluation is a single point of scheduling throughput.
  - revisit_when: Horizontal scheduler scaling becomes necessary.

## Data model
- **User**: id, username, email, password_hash, password_salt, roles, preferences
- **Role**: id, name, entity, entity_id, permissions
- **Permission**: entity, entity_id, access_level
- **UserProject**: user_id, project
- **Oauth2AccessToken**: token, user, expires, application
  - user -> User (many-to-one)
- **Secret**: name, value, repo_name, key_uuid
- **Backfill**: id, pipeline_uuid, pipeline_schedule_id, name, interval_type, interval_units, start_datetime, end_datetime, status
  - pipeline_uuid -> Pipeline (many-to-one)
  - pipeline_schedule_id -> PipelineSchedule (many-to-one)
- **BackfillRun**: pipeline_run, execution_date, backfill_id
  - backfill_id -> Backfill (many-to-one)
  - pipeline_run -> PipelineRun (many-to-one)
- **Pipeline**: uuid, type, blocks_by_uuid, variables, triggers, repo_path
- **Block**: uuid, type, upstream_blocks, downstream_blocks, conditional_blocks, settings, retry_config
- **PipelineFile**: metadata_yaml, block_files, variables_dir, triggers_yaml
- **PipelineRun**: id, pipeline_uuid, pipeline_schedule_id, execution_date, status, variables, metrics, backfill_id
  - pipeline_uuid -> Pipeline (many-to-one)
  - pipeline_schedule_id -> PipelineSchedule (many-to-one)
  - backfill_id -> Backfill (many-to-one)
- **BlockRun**: id, pipeline_run_id, block_uuid, status, started_at, completed_at, metrics
  - pipeline_run_id -> PipelineRun (many-to-one)
  - block_uuid -> Block (many-to-one)
- **RetryConfig**: retries, delay, max_delay, exponential_backoff
- **Job**: job_type, block_run_id, process
  - block_run_id -> BlockRun (many-to-one)
- **Trigger**: name, pipeline_uuid, schedule_type, schedule_interval, status, start_time, variables, sla, settings
  - pipeline_uuid -> Pipeline (many-to-one)
- **PipelineSchedule**: id, trigger_config, status, last_enabled_at, token
- **ScheduleSettings**: skip_if_previous_running, allow_blocks_to_fail, create_initial_pipeline_run, landing_time_enabled, pipeline_run_limit, timeout, timeout_status
- **Variable**: key, pipeline_uuid, block_uuid, data, metadata, variable_type
  - pipeline_uuid -> Pipeline (many-to-one)
  - block_uuid -> Block (many-to-one)
- **GlobalVariable**: key, value, project
- **GlobalDataProduct**: uuid, producer_pipeline, consumers, latest_data
  - producer_pipeline -> Pipeline (many-to-one)

## Contracts
- Contract `api_trigger_endpoint` [http] External API client -> triggers (TRG-R12, ACC-R06, ACC-R09)
  - idempotency: run creation per schedule and execution date honors prevent_duplicates so retried calls do not double-launch
- Contract `scheduler_cycle` [job] triggers -> runs (TRG-R03, TRG-R09, TRG-R10, RUN-R01)
  - idempotency: each schedule and execution date yields at most one pipeline run per cycle
  - on_failure: enqueue failures are logged and the trigger is re-evaluated on the next cycle; quotas defer rather than drop runs
- Contract `block_execution_queue` [queue] runs -> Block executor (RUN-R02, RUN-R10, RUN-R12)
  - idempotency: block runs are keyed by pipeline_run_id and block_uuid so a redelivered job resumes the same run state
  - on_failure: orphaned running or queued block runs whose job process died are reset to initial and rescheduled
- Contract `backfill_fanout` [job] backfills -> runs (BCK-R01, BCK-R08, BCK-R09)
  - idempotency: each interval produces one pipeline run tied to the backfill id
  - on_failure: cancelling a backfill stops scheduling of remaining intervals; failures surface on the backfill status
- Contract `data_product_event` [event] variables -> triggers (TRG-R13, VAR-R07)
  - idempotency: consumer pipelines trigger once per published global data product update
  - on_failure: na: in-process dispatch; failures are logged and the next update re-triggers consumers

---
Gate status: OK
