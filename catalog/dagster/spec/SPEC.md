# Spec (generated; do not edit)

**Python data orchestration framework where engineers define assets, jobs, schedules and sensors as code, then a daemon executes runs and materializes data assets on demand or on a schedule.**  (size L)

**Users:** engineer: Data engineer who defines pipelines as Python code (assets, jobs, sensors, schedules) and commits them to a code location; operator: Person who launches runs, inspects run status, launches backfills and reacts to failed runs through the UI or GraphQL API; downstream_asset: Asset that consumes the output of another asset through declared dependencies; automation_daemon: Internal daemon evaluating sensors, schedules and automation conditions that submits run requests on behalf of definitions

**Scope:** asset definitions (single, multi-asset, unexecutable external assets), dependencies and asset checks; job, op and graph composition into executable units, run config schemas, resources and hooks; run lifecycle statuses, step execution ordering, retries and failure propagation; schedule definitions with cron strings, execution timezones, default status and run request production; sensor definitions with tick evaluation, persisted cursor, run request deduplication and skip reasons; partition definitions (static, dynamic, time-window, multi-partition), partitioned runs and backfill semantics; declarative automation conditions and auto-materialize policies evaluated by the daemon

**Out of scope:** Dagster Cloud, hybrid agent deployment and Plus/Enterprise features; GraphQL schema details, React webserver UI rendering and Deno compute internals; Storage backend internals (SQLAlchemy event log, run storage concurrency) beyond what the run lifecycle contract exposes; gRPC code server protocol, run launcher/container orchestration and cluster scaling; Asset IO manager plugins, catalog lineage UI and cross-code-location federation; Prometheus metrics exposition and alerting rules shipped in Helm charts; Deployment of user code (Dockerfile/docker-compose/k8s manifests)

## assets (AST) - Asset definitions that map computation to data products, their dependency graph, multi-asset fan-out, unexecutable external assets and asset checks.
- **AssetKey**: path, module
- **AssetSpec**: key, deps, kinds, partitioning, freshness, automation, metadata, description
- **AssetsDefinition**: specs, node_def, resource_defs, can_subset, backfill_policy
- **AssetCheckSpec**: key, asset_keys, blocking, description
- **SourceAsset**: key, observation_fn, resource_defs
- States AssetsDefinition: defined -> materializable | unexecutable
- `AST-R01` An asset is identified by an AssetKey composed of one or more path components joined by slashes; the same key cannot be produced by two executable assets.
- `AST-R02` Declaring an upstream asset parameter on an asset's computation creates a dependency edge; the upstream asset must be executed before the downstream one.
- `AST-R03` An asset without a computation (node_def) is unexecutable and can only be referenced as an upstream dependency or observation target, never materialized.
- `AST-R04` A multi-asset produces several asset keys from one node and may also declare keys it does not execute, so partially materialized subsets remain valid.
- `AST-R05` An asset that cannot be subset requires every one of its keys to be materialized in the same run; a subsettable asset may run with a subset of its keys.
- `AST-R06` Asset checks attach assertions to an asset and are evaluated in the same run as the asset; a check can be marked blocking so a failed check fails the step.
- `AST-R07` An observable source asset produces observations through an observation function instead of materializations, letting freshness be tracked without writing data.
- `AST-R08` Every asset spec may carry kinds (e.g. table, view), metadata, description, owners and automation policy, and these attributes are validated at definition load time.
- `AST-R09` Conflicting partition definitions across assets produced by one non-subsettable node raise an invalid definition error at load time.
- `AST-R10` Dependencies between assets must form an acyclic graph; a cycle in asset dependencies is rejected when definitions are loaded.
- `AST-R11` An asset may declare an automation condition or legacy auto-materialize policy that the daemon evaluates to decide whether to request materialization.
- `AST-R12` An asset may declare a freshness policy describing the maximum tolerated data lag; the freshness evaluator compares last materialization or observation time against it.
- `AST-R13` When an asset's upstream dependencies change partitions, a partition mapping decides which upstream partition keys feed each downstream partition key.

**Stories:**
- `AST-UC01` [P1] Engineer defines a downstream asset depending on an upstream asset (AST-R02, AST-R10)
  - Given upstream asset A and downstream asset B declared with A as input, when the job executes, then A completes before B
  - Given assets A and B depending on each other, when definitions load, then a cycle error is raised
- `AST-UC02` [P1] Multi-asset produces several keys and supports partial materialization (AST-R04, AST-R05)
  - Given a subsettable multi-asset with keys A and B, when only A is selected, then only A is materialized
  - Given a non-subsettable multi-asset with keys A and B, when only A is selected, then an error is raised
- `AST-UC03` [P2] Source asset is observed without materialization (AST-R03, AST-R07)
  - Given an observable source asset, when the observation function runs, then an observation event is recorded and no materialization is written
- `AST-UC04` [P2] Asset checks validate output inside the materialization run (AST-R06)
  - Given a blocking asset check that fails, when the asset step finishes, then the step is marked failed

## jobs (JOB) - Jobs, graphs and ops that define executable units, run configuration and resource injection, step execution ordering, retries and the run status lifecycle.
- **Job**: name, graph_def, config_mapping, tags, op_selection
- **Graph**: name, dependency_structure, input_defs, output_defs
- **Op**: name, compute_fn, input_defs, output_defs, retry_policy, hooks, required_resource_keys
- **Step**: key, op, inputs, outputs, status
- **Run**: run_id, job_name, status, run_config, tags, ops, assets
- **Resource**: key, resource_fn, config_schema, required
- **Hook**: name, hook_fn, target
- States Run: not_started -> queued -> starting -> started -> success | failure | canceled | canceling
- States Step: pending -> started -> success | failure | skipped
- `JOB-R01` A job is a named executable unit composed of ops and graphs; execution resolves the job's dependency structure into a set of steps ordered by data dependencies.
- `JOB-R02` Steps execute only after every upstream step they depend on has succeeded; a step whose upstream step failed or was skipped is itself marked skipped.
- `JOB-R03` Run config is validated against the job's config schema before execution; a run request with invalid config is rejected instead of launched.
- `JOB-R04` Resources are injected into ops by key; every required resource must be bound at definition or launch time, otherwise the definition is invalid.
- `JOB-R05` A retry policy defines max retries, delay and optional backoff/jitter per op; a failed step is retried up to that limit before the step is marked failed.
- `JOB-R06` Hooks declared on an op or job run when the target completes; success hooks fire on success and failure hooks fire on failure.
- `JOB-R07` A graph composes ops into a reusable dependency structure and can be nested inside jobs and other graphs.
- `JOB-R08` Runs carry tags and run config; tags such as partition and job selectors are recorded on the run and influence step behavior.
- `JOB-R09` A run transitions through not_started, queued, starting, started and then a terminal status of success, failure or canceled; canceling is the intermediate state before canceled.
- `JOB-R10` Canceling a started run marks it canceling and the executor terminates in-flight steps; already completed steps keep their events.
- `JOB-R11` A job can be derived implicitly from an asset selection, in which case its steps are the assets needed to materialize the selection.
- `JOB-R12` Steps with no data dependency between them may execute concurrently when the executor supports parallelism.
- `JOB-R13` Op outputs feed downstream inputs by name; a step with unsatisfied required inputs cannot be scheduled.

**Stories:**
- `JOB-UC01` [P1] Engineer defines a job chaining ops with data dependencies (JOB-R01, JOB-R02, JOB-R07, JOB-R13)
  - Given ops A, B and C where B depends on A and C depends on B, when the job runs, then execution order is A then B then C
  - Given A fails, when the run continues, then B and C are marked skipped and the run ends in failure
- `JOB-UC02` [P1] Operator launches a run and observes its status lifecycle (JOB-R09)
  - Given a launched run, when execution starts, then status moves to started and finally to success or failure
- `JOB-UC03` [P1] Step retries per retry policy before failing the run (JOB-R05, JOB-R02)
  - Given an op with max_retries 2 that fails once then succeeds, when the step runs, then it succeeds after one retry
  - Given an op with max_retries 1 that always fails, when the step runs, then the run ends in failure
- `JOB-UC04` [P2] Invalid run config is rejected at launch (JOB-R03)
  - Given a job whose config schema requires field x, when a run is launched without x, then the launch is rejected

## schedules (SCH) - Schedule definitions that evaluate a cron expression on a daemon tick and submit run requests for jobs or asset selections, including partitioned schedules.
- **ScheduleDefinition**: name, cron_string, execution_timezone, target, default_status, tags
- **PartitionedConfig**: partitions_def, run_config_for_partition_key, tags_for_partition_key
- **RunRequest**: run_key, job_name, run_config, tags, partition_key, asset_selection
- States ScheduleDefinition: stopped -> running | running -> stopped
- `SCH-R01` A schedule is defined by a name, a cron string and an execution timezone; the daemon evaluates it on each cron tick while the schedule is running.
- `SCH-R02` A schedule defaults to stopped status at definition time unless an explicit default status of running is set; only running schedules produce run requests.
- `SCH-R03` Each schedule evaluation yields zero or more run requests; a tick that decides not to launch returns a skip reason instead of a run request.
- `SCH-R04` A run request carries a job target, run config, tags and optionally a partition key; submitted requests create runs honoring the same config validation as manual launches.
- `SCH-R05` A partitioned schedule maps each partition key to run config and tags through a partitioned config, producing one run request per partition on its tick.
- `SCH-R06` The cron string is interpreted in the schedule's execution timezone, so the same expression can fire at different UTC instants per timezone.
- `SCH-R07` A run request may carry a run key used for idempotent deduplication; a request whose run key already launched a run is skipped.
- `SCH-R08` A schedule evaluation that raises an error is recorded as a failed tick and retried on the next cron occurrence instead of blocking the daemon.
- `SCH-R09` Schedules targeting asset selections produce run requests that materialize exactly the selected assets and their required upstream dependencies.
- `SCH-R10` Schedule state transitions between running and stopped are recorded so a restarted daemon resumes the persisted status rather than the definition default.

**Stories:**
- `SCH-UC01` [P1] Engineer defines a cron schedule that launches a job every hour (SCH-R01, SCH-R02, SCH-R04, SCH-R06)
  - Given a schedule '0 * * * *' in UTC set to running, when the hour ticks, then a run request for the job is submitted
  - Given the same schedule with default status stopped, when the hour ticks, then no run is launched until it is started
- `SCH-UC02` [P1] Partitioned schedule materializes each partition once per tick (SCH-R05, SCH-R04)
  - Given a daily-partitioned schedule, when its cron tick fires, then one run request per partition key is produced with partition tags
- `SCH-UC03` [P2] Duplicate run keys are skipped idempotently (SCH-R07)
  - Given a run request with run_key k that already launched a run, when the same request is submitted again, then no second run is created

## sensors (SEN) - Sensor definitions whose tick functions inspect external state and return run requests, with a persisted cursor, throttle interval and idempotent run keys.
- **SensorDefinition**: name, tick_fn, target, minimum_interval_seconds, default_status
- **SensorContext**: cursor, last_run_key, instance, resources
- **SensorTick**: sensor_name, status, timestamp, run_requests, skip_reason, error
- **RunRequest**: run_key, job_name, run_config, tags, partition_key, asset_selection
- States SensorTick: evaluating -> success | failure | skipped
- `SEN-R01` A sensor tick function runs on each daemon evaluation and must return a skip reason or one or more run requests, or a combined result containing both.
- `SEN-R02` The sensor cursor is a persisted opaque string passed into every tick and updated by the tick so state survives daemon restarts.
- `SEN-R03` A sensor evaluates at most once per minimum interval, which defaults to 30 seconds, preventing tighter polling than configured.
- `SEN-R04` A sensor defaults to stopped status at load time unless an explicit running default is set, mirroring schedule behavior.
- `SEN-R05` Each submitted run request may carry a run key; if the key already launched a run, the duplicate request is skipped idempotently.
- `SEN-R06` A tick that raises an exception is recorded as a failed sensor tick with the error, and evaluation resumes on the next interval.
- `SEN-R07` A run status sensor monitors another job's run status transitions and yields run requests when configured statuses occur, such as failure.
- `SEN-R08` Run requests submitted by sensors follow the same config validation and launch path as schedule requests.
- `SEN-R09` A sensor targeting an asset selection produces run requests that materialize the selected assets; requests can also seed backfills when the target supports them.
- `SEN-R10` Skipped ticks are recorded with a reason so operators can see why no run was launched.
- `SEN-R11` The tick context exposes the cursor, instance and bound resources so the sensor can read external systems and write checkpoint state.

**Stories:**
- `SEN-UC01` [P1] Sensor polls an external system and launches a run per new item (SEN-R01, SEN-R02, SEN-R05, SEN-R11)
  - Given a sensor whose cursor holds the last processed id, when a tick sees new items, then it returns one run request per item and updates the cursor
  - Given a run request whose run key was already used, when the tick resubmits it, then the duplicate run is skipped
- `SEN-UC02` [P1] Throttle and failure behavior keep polling bounded (SEN-R03, SEN-R06)
  - Given minimum_interval_seconds 60, when ticks arrive faster, then evaluations are spaced at least 60 seconds apart
  - Given a tick that raises, when the next interval arrives, then a new evaluation is attempted and the error is visible in tick history
- `SEN-UC03` [P2] Run status sensor reacts to failed runs of a monitored job (SEN-R07)
  - Given a monitored job whose run just failed, when the sensor evaluates, then it yields a run request targeting the remediation job

## partitions (PAR) - Partition definitions that enumerate valid keys, partitioned run tagging and config resolution, dynamic partition mutation and backfill execution across key ranges.
- **PartitionsDefinition**: partition_type, keys_or_schedule, timezone, start, end
- **PartitionKey**: key, partitions_def
- **PartitionKeyRange**: start_key, end_key, partitions_def
- **PartitionMapping**: downstream_def, upstream_def, map_fn
- **Backfill**: id, job_name, partition_keys, status, partitions_def
- States Backfill: requested -> in_progress -> completed | failed | canceled
- `PAR-R01` A partitions definition declares either a static list of keys, a time-window schedule with cron and timezone, or a dynamic set mutated at runtime.
- `PAR-R02` A run targeting a partition key is validated against the target's partitions definition; an unknown key is rejected before the run is created.
- `PAR-R03` A partitioned run records the partition key in run tags and resolves its run config through the partitioned config for that key.
- `PAR-R04` Time-window partitions derive keys from a cron schedule and timezone, so the current partition advances on schedule boundaries rather than on demand.
- `PAR-R05` Dynamic partitions can be added or deleted through partition requests attached to run requests; requests are applied when the run launches.
- `PAR-R06` When upstream and downstream assets use different partitions definitions, a partition mapping computes which upstream keys each downstream key depends on.
- `PAR-R07` A backfill iterates a set of partition keys or a contiguous key range and launches one run per key, respecting partition dependency order.
- `PAR-R08` Asset backfills additionally honor partition mappings so each downstream partition receives the correct upstream partition runs.
- `PAR-R09` A backfill transitions from requested to in_progress while partition runs execute and reaches completed only after every partition run finishes successfully.
- `PAR-R10` Canceling a backfill stops launching new partition runs; already launched runs continue to completion.
- `PAR-R11` Multi-partition definitions produce the cartesian product of their child partition keys, and runs may target a single combined key.
- `PAR-R12` A backfill that fails a partition run marks the backfill failed once no further progress is possible, while remaining partition state stays inspectable.

**Stories:**
- `PAR-UC01` [P1] Operator backfills a daily-partitioned asset job for a date range (PAR-R02, PAR-R03, PAR-R07, PAR-R09)
  - Given a daily partitions definition and keys 2024-01-01 to 2024-01-07, when a backfill is launched, then one run per day executes in order and the backfill completes when all succeed
- `PAR-UC02` [P1] Partitioned run carries correct tags and config (PAR-R02, PAR-R03)
  - Given a partitioned job, when a run is launched for key K, then the run has partition tags and config resolved for K
  - Given a key not in the definition, when a run is launched, then the request is rejected
- `PAR-UC03` [P2] Downstream hourly asset depends on daily upstream via mapping (PAR-R06, PAR-R08)
  - Given a daily upstream and hourly downstream with a mapping, when the downstream partition runs, then only the corresponding daily upstream partition is required

## automation (AUT) - Declarative automation conditions and auto-materialize policies that let the daemon decide per asset whether to request materialization on each evaluation tick.
- **AutomationCondition**: expression, asset_key, evaluation_state
- **AutomationOperand**: kind, asset_key, parameters
- **AutomationDecision**: asset_key, action, reason, timestamp
- **AssetDaemonCursor**: key, last_evaluation_timestamp, serialized_state
- States AutomationDecision: requested -> launched | skipped | failed
- `AUT-R01` An automation condition is a composable boolean expression over operands and operators attached to an asset, evaluated by the daemon on each tick.
- `AUT-R02` Operands inspect facts such as whether upstream assets were newly updated, whether a cron schedule has fired, whether the asset is missing a materialization, or the status of the newest run.
- `AUT-R03` Boolean operators combine operands with and, or, not semantics, and dependency operators express conditions over upstream or downstream assets.
- `AUT-R04` The automation condition sensor evaluates every asset carrying an automation condition once per daemon tick and collects the resulting decisions.
- `AUT-R05` A materialization is requested only when the evaluated decision requires it and differs from the asset's last materialization state, avoiding redundant launches.
- `AUT-R06` Legacy auto-materialize policies remain supported: eager requests materialization when upstream data changes, lazy waits until downstream assets demand it.
- `AUT-R07` The daemon persists an evaluation cursor per asset so ticks resume from the last evaluated timestamp instead of re-scanning history.
- `AUT-R08` Conditions scoped with a since operator only consider updates after a configurable time window.
- `AUT-R09` Automation conditions require an executable asset; attaching one to an unexecutable asset is invalid at definition time.
- `AUT-R10` Freshness policies feed the same evaluation pipeline, producing lag evaluations that operators and conditions can consume.
- `AUT-R11` When several automation decisions target overlapping asset sets, the daemon deduplicates requests so each asset is materialized at most once per tick.
- `AUT-R12` An automation condition evaluation that raises is recorded as a tick error and retried on the next daemon interval.

**Stories:**
- `AUT-UC01` [P1] Asset auto-materializes when upstream data changes (AUT-R01, AUT-R02, AUT-R04, AUT-R05)
  - Given asset B with condition 'newly updated upstream', when upstream A materializes, then the next tick requests B's materialization
  - Given B already materialized after A's update, when the next tick evaluates, then no new request is emitted
- `AUT-UC02` [P2] Legacy eager policy keeps assets fresh on dependency changes (AUT-R06)
  - Given an asset with eager auto-materialize policy, when an upstream asset updates, then the daemon requests materialization without manual intervention
- `AUT-UC03` [P2] Daemon restart does not re-evaluate already processed updates (AUT-R07, AUT-R08)
  - Given a daemon restart mid-day, when ticks resume, then each asset evaluates only updates since its persisted cursor

## Non-functional
- `NF01` A job run executes steps in dependency order, running independent steps in parallel when the executor supports it, and fails the run once a required step exhausts its retries.
- `NF02` Sensor ticks are throttled to at most one evaluation per sensor per minimum interval, and duplicate run keys are idempotently skipped so repeated ticks never launch duplicate runs.
- `NF03` Partitioned runs record their partition tags on the run and produce one run per partition key or per contiguous partition range, validated against the target's partitions definition.
- `NF04` Automation conditions and freshness policies are evaluated by a daemon tick and only request changes when the computed automation decision differs from the asset's last materialization state.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream dagster-io/dagster at commit a07bcd311caf012eec467d175668d5f5bb2d807d on branch master, focusing on python_modules/dagster core definitions and execution.
- `A02` Coverage is partial: the gRPC layer, webserver UI, storage backends and cloud/agent packaging are out of scope; daemon-side evaluation is described at the contract level.
- `A03` dagster-graphql mutations are treated as thin wrappers over the same definitions; no GraphQL-specific rules are extracted.

## Constraints
- **team**: na: community-maintained open-source project stewarded by Dagster Labs and contributors
- **deadline**: na: no fixed deadline; releases follow the upstream maintainers
- **budget_monthly**: na: open-source framework; users bring their own compute and storage
- **infra_allowed**: ['python', 'grpc', 'react', 'sqlite', 'postgres', 'dagster', 'docker']
- **infra_forbidden**: ['kafka', 'service-mesh']

## Technical plan
- **language**: Python framework (dagster core) with user code loaded via gRPC code locations
- **api**: GraphQL webserver/UI for runs, assets, schedules and sensors
- **orchestration**: Daemon evaluating schedules, sensors and automation conditions into run requests
- **storage**: Pluggable run/event log storage (SQLite default, Postgres for production)
- **compute**: Pluggable executors and run launchers (in-process, multiprocess, Celery or container-based)
- `D01` Assets, jobs, ops and graphs share one dependency-graph model rather than separate pipeline types
  - because: AST-R01 to AST-R12 and JOB-R01 to JOB-R13 define a single acyclic graph where assets are declarative outputs and jobs are executable units
  - rejected: Separate DSLs for batch pipelines vs asset graphs
  - accepted_loss: Conceptual overhead: users must learn assets, checks, sources and jobs as one model
  - revisit_when: A workload class cannot be expressed as assets plus ops
- `D02` Schedules, sensors and automation conditions are code-defined declarations evaluated by a daemon tick, not imperative scripts
  - because: SCH-R01, SEN-R01 and AUT-R04 give declarative triggers with persisted cursors and idempotent run keys (NF02)
  - rejected: Cron calling CLI commands or imperative polling loops
  - accepted_loss: Trigger logic is constrained to the condition/operand expression language
  - revisit_when: Operators need triggers the expression language cannot express
- `D03` Run and event log storage is pluggable with SQLite for dev and Postgres/MySQL for production
  - because: constraints allow sqlite/postgres; a storage interface keeps single-node dev zero-dependency
  - rejected: Mandating an external database for every deployment
  - accepted_loss: SQLite mode is not suitable for concurrent production daemons
  - revisit_when: Storage backends beyond SQL are needed (e.g. warehouse-native event logs)
- `D04` Run requests carry run keys so duplicate ticks and retries are idempotently skipped
  - because: NF02 and SCH-R07/SEN-R05 require at-most-once launch semantics across daemon restarts
  - rejected: Timestamp-only deduplication or best-effort launch
  - accepted_loss: Callers must generate stable run keys; collisions silently skip launches
  - revisit_when: Workloads need guaranteed at-least-once launch with external dedup
- `D05` Partition mappings decouple upstream and downstream partitions definitions instead of requiring identical partitioning
  - because: PAR-R06 and PAR-R08 let assets with different time windows or key sets backfill correctly
  - rejected: Requiring all assets in a backfill to share one partitions definition
  - accepted_loss: Mapping functions add a layer users must understand and test
  - revisit_when: Mapping coverage proves insufficient for common reshaping cases

## Data model
- **AssetKey**: path, module
- **AssetSpec**: key, deps, kinds, partitioning, freshness, automation, metadata, description
  - key -> AssetKey (many-to-one)
  - deps -> AssetKey (many-to-many)
- **AssetsDefinition**: specs, node_def, resource_defs, can_subset, backfill_policy
  - specs -> AssetSpec (one-to-many)
- **AssetCheckSpec**: key, asset_keys, blocking, description
  - key -> AssetKey (many-to-one)
  - asset_keys -> AssetKey (many-to-many)
- **SourceAsset**: key, observation_fn, resource_defs
  - key -> AssetKey (many-to-one)
- **AutomationCondition**: expression, asset_key, evaluation_state
  - asset_key -> AssetKey (many-to-one)
- **AutomationOperand**: kind, asset_key, parameters
  - asset_key -> AssetKey (many-to-one)
- **AutomationDecision**: asset_key, action, reason, timestamp
  - asset_key -> AssetKey (many-to-one)
- **AssetDaemonCursor**: key, last_evaluation_timestamp, serialized_state
  - key -> AssetKey (many-to-one)
- **Job**: name, graph_def, config_mapping, tags, op_selection
  - graph_def -> Graph (many-to-one)
- **Graph**: name, dependency_structure, input_defs, output_defs
- **Op**: name, compute_fn, input_defs, output_defs, retry_policy, hooks, required_resource_keys
- **Step**: key, op, inputs, outputs, status
  - op -> Op (many-to-one)
- **Run**: run_id, job_name, status, run_config, tags, ops, assets
  - job_name -> Job (many-to-one)
- **Resource**: key, resource_fn, config_schema, required
- **Hook**: name, hook_fn, target
- **PartitionsDefinition**: partition_type, keys_or_schedule, timezone, start, end
- **PartitionKey**: key, partitions_def
  - partitions_def -> PartitionsDefinition (many-to-one)
- **PartitionKeyRange**: start_key, end_key, partitions_def
  - partitions_def -> PartitionsDefinition (many-to-one)
- **PartitionMapping**: downstream_def, upstream_def, map_fn
  - downstream_def -> PartitionsDefinition (many-to-one)
  - upstream_def -> PartitionsDefinition (many-to-one)
- **Backfill**: id, job_name, partition_keys, status, partitions_def
  - job_name -> Job (many-to-one)
  - partitions_def -> PartitionsDefinition (many-to-one)
- **ScheduleDefinition**: name, cron_string, execution_timezone, target, default_status, tags
  - target -> Job (many-to-one)
- **PartitionedConfig**: partitions_def, run_config_for_partition_key, tags_for_partition_key
  - partitions_def -> PartitionsDefinition (many-to-one)
- **RunRequest**: run_key, job_name, run_config, tags, partition_key, asset_selection
  - job_name -> Job (many-to-one)
- **SensorDefinition**: name, tick_fn, target, minimum_interval_seconds, default_status
  - target -> Job (many-to-one)
- **SensorContext**: cursor, last_run_key, instance, resources
- **SensorTick**: sensor_name, status, timestamp, run_requests, skip_reason, error
  - sensor_name -> SensorDefinition (many-to-one)

## Contracts
- Contract `graphql-run-launch` [http] Dagster UI -> jobs (JOB-R03, JOB-R08, JOB-R09)
  - idempotency: Run config is validated against the job schema before launch; run keys deduplicate retries (JOB-R03)
- Contract `schedule-daemon-tick` [job] schedules -> jobs (SCH-R01, SCH-R02, SCH-R03, SCH-R04, SCH-R07, SCH-R08, SCH-R10)
  - idempotency: Run keys make repeated ticks skip already-launched runs (SCH-R07, NF02)
  - on_failure: A raising tick is recorded as a failed evaluation and retried next interval (SCH-R08)
- Contract `sensor-daemon-tick` [job] sensors -> jobs (SEN-R01, SEN-R02, SEN-R03, SEN-R04, SEN-R05, SEN-R06, SEN-R10)
  - idempotency: Cursor persistence plus run keys make ticks resumable and launches deduplicated (SEN-R02, SEN-R05)
  - on_failure: Tick exceptions are recorded with the error and retried on the next interval (SEN-R06)
- Contract `automation-daemon-tick` [job] automation -> assets (AUT-R04, AUT-R05, AUT-R07, AUT-R11, AUT-R12)
  - idempotency: Decisions differing from last materialization state are the only ones that request runs (AUT-R05, NF04)
  - on_failure: Evaluation errors are recorded as tick errors and retried next tick (AUT-R12)
- Contract `backfill-launch` [job] partitions -> jobs (PAR-R07, PAR-R08, PAR-R09, PAR-R10, PAR-R12)
  - idempotency: One run per partition key or range; cancel stops new launches but lets in-flight runs finish (PAR-R07, PAR-R10)
  - on_failure: A failed partition run marks the backfill failed once no progress is possible (PAR-R12)
- Contract `asset-materialization-events` [event] assets -> automation -> Event Log Storage (AST-R08, AST-R11, AUT-R02, AUT-R05)
  - idempotency: Materializations are recorded once per asset evaluation; automation dedupes overlapping decisions (AUT-R11)
  - on_failure: Event write failures surface as run errors; the asset result is not silently lost

---
Gate status: OK
