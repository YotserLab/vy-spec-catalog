# Spec (generated; do not edit)

**Automation platform where workspace members deploy scripts and flows, then execute them asynchronously through tagged workers, queues and schedules.**  (size M)

**Users:** workspace_admin: Workspace member with admin rights who manages privileged runnables and destructive lifecycle actions; author: Workspace member whose role can write and deploy code-bearing scripts, flows and schedules; operator: Workspace member whose role can run or manage only the resources granted by workspace configuration; api_client: External integration authenticated with a token and constrained by the same workspace scopes; worker: Internal worker process that claims queued jobs, executes them and reports completion

**Scope:** versioned script deployment, archival and deletion; versioned flow definition, composition validation and dependency deployment; asynchronous job enqueueing, tagging, claiming, cancellation, completion, retries and zombie recovery; cron schedule creation, enablement, pausing, overlap control and completion handlers; worker tags, dedicated workers, concurrency, heartbeats and queue recovery

**Out of scope:** application builder, raw apps, dashboards and frontend behavior; approval steps, human-in-the-loop forms and AI agents; native trigger types such as Kafka, MQTT, SQS, Postgres, email and websocket; billing, licensing procurement, SSO, user invitations and instance authentication; object storage, asset indexing, git sync, CI test orchestration and embedding/analytics subsystems

## scripts (SCR) - Deployment, immutable versioning, lineage, validation, archival and deletion of executable scripts in a workspace.
- **ScriptVersion**: workspace_id, hash, path, parent_hashes, summary, description, content, lock, schema, language, kind, tag, archived, deleted, draft_only, concurrent_limit, concurrency_time_window_s, cache_ttl, dedicated_worker, priority, timeout, restart_unless_cancelled, concurrency_key, visible_to_runner_only, job_token_scopes, created_by, created_at
- **ScriptDraft**: workspace_id, path, value, created_at, owner_email
- States ScriptVersion: deployed_head -> archived | deleted; archived -> superseded | restored_by_redeploy | deleted
- `SCR-R01` A script deployment computes its hash from content, settings, run-as identity and deployer; inserting the same hash twice in one workspace is rejected.
- `SCR-R02` A workspace path can have only one non-archived script version; a valid superseding deployment archives its parent version in the same transaction.
- `SCR-R03` Script lineage is linear per workspace: no two versions may have the same direct parent hash, and the parent row is locked while this is checked.
- `SCR-R04` A parentless deployment onto a live path is rejected as a path conflict; an automatic-parent deployment instead chains onto the current live head under an advisory lock.
- `SCR-R05` When a deployment omits the input schema, the server infers it from the script code or carries forward the parent schema when inference fails.
- `SCR-R06` Timeout and concurrency values of zero or less are normalized to disabled rather than stored as immediate-timeout or zero-slot settings.
- `SCR-R07` Only a workspace admin may deploy a script marked for dedicated workers or modify a path already running on dedicated workers.
- `SCR-R08` Renaming a script requires write scope on both source and destination paths plus ownership of the source user or folder path.
- `SCR-R09` Archiving a script removes its live trigger and static-asset registrations and hides it from default listings, but retains its immutable versions.
- `SCR-R10` Deleting one hash is admin-only and soft-deletes it by blanking content, lock and schema while marking archived and deleted.
- `SCR-R11` Deleting a whole script path is admin-only, removes all versions and drafts, and stores the deleted rows in the workspace trashbin before hard deletion.
- `SCR-R12` On the hosted cloud, a workspace is limited to 5000 script rows, a 300-character summary and a 3000-character description.
- `SCR-R13` Script deploy, archive and delete operations write audit records containing the operation, actor, workspace and script path or hash.

**Stories:**
- `SCR-UC01` [P1] Author deploys a new script version and makes it the live head (SCR-R01, SCR-R02, SCR-R03, SCR-R05)
  - Given an existing live script, when the author deploys changed content with its head as parent, then the parent is archived and the new hash becomes live
  - Given identical content, settings, identity and deployer, when the author deploys again, then the duplicate hash is rejected
- `SCR-UC02` [P1] Author safely redeploys through an API client that does not know the current parent (SCR-R04)
  - Given an automatic-parent deployment, when two clients deploy concurrently to one path, then they serialize and the second chains onto the first committed head
  - Given a live script at the destination and no parent resolution mode, when the client deploys, then a path conflict is returned
- `SCR-UC03` [P1] Workspace admin retires a script without losing historical evidence (SCR-R09, SCR-R10, SCR-R13)
  - Given a live script, when the owner archives it, then it disappears from default listings and its trigger registrations are cleared
  - Given a script hash, when a non-admin calls delete by hash, then the request is forbidden
- `SCR-UC04` [P2] Workspace admin moves a script to another folder path (SCR-R08)
  - Given a token scoped only to the destination, when the author renames from a source they do not own, then the rename is rejected
  - Given ownership of the source and write scope on both paths, when the author renames, then lineage continues at the destination
- `SCR-UC05` [P2] Workspace enforces execution settings without accidental zero values (SCR-R06, SCR-R07)
  - Given timeout 0 in a deployment, when it is saved, then the stored timeout is unset rather than zero seconds
  - Given a non-admin author and dedicated_worker true, when deployment is attempted, then permission is denied

## flows (FLW) - Composition, validation, immutable versions and lifecycle of multi-step workflow definitions.
- **Flow**: workspace_id, path, summary, description, value, schema, edited_by, edited_at, archived, extra_perms, dependency_job, draft_only, tag, dedicated_worker, timeout, visible_to_runner_only, concurrency_key, versions, on_behalf_of, labels, job_token_scopes
- **FlowVersion**: id, workspace_id, path, value, schema, created_by, created_at
- **FlowModule**: id, value, retry, stop_after_if, input_transforms, tag_override, apply_preprocessor
- States Flow: active -> archived | deleted | renamed; archived -> active
- States FlowVersion: created -> immutable_reference
- `FLW-R01` A flow path is unique per workspace; creating a second flow at an existing path is rejected.
- `FLW-R02` A flow cannot use the same path as a schedule unless that schedule triggers the flow itself.
- `FLW-R03` Every flow create or update appends a new immutable flow_version row and records its id in the flow's versions array.
- `FLW-R04` Creating or updating a flow queues a dependency job for the new version and stores that job id on the flow before the deployment transaction commits.
- `FLW-R05` Script and sub-flow step references must be empty or workspace paths beginning with u/, f/, g/ or hub/; absolute and leading-slash filesystem paths are rejected.
- `FLW-R06` A flow step retry with exponential attempts greater than zero requires exponential seconds greater than zero.
- `FLW-R07` Flow timeout values of zero or less are normalized to unset rather than causing immediate cancellation.
- `FLW-R08` When a flow has a custom worker tag, that tag propagates to every nested step and sub-flow unless preserve_step_tags is true, in which case only steps without their own tag inherit it.
- `FLW-R09` Only a workspace admin may deploy or modify a flow whose dedicated_worker setting is true.
- `FLW-R10` An operator with compose-only builder rights may save only flows whose steps and dynamic behavior pass composition authorization; dynamic dropdown code makes the flow developer-only.
- `FLW-R11` Archiving a flow is reversible, clears its static-asset registrations and records a flow archive audit event.
- `FLW-R12` Deleting a flow removes its drafts and flow row, captures the row, versions, nodes and drafts in the trashbin, and sets aside versions for restoration.
- `FLW-R13` Renaming a flow copies the current row to the destination, retargets versions, nodes and captures, then deletes the source row in the same transaction.
- `FLW-R14` On the hosted cloud, a workspace is limited to 1000 flow rows, a 300-character summary and a 3000-character description.

**Stories:**
- `FLW-UC01` [P1] Author creates a multi-step flow and receives a runnable deployed version (FLW-R01, FLW-R03, FLW-R04, FLW-R05)
  - Given valid modules and a free path, when the author creates the flow, then a flow_version is appended and a dependency job is queued
  - Given a step referencing /tmp/local/script, when the author saves the flow, then validation rejects the path
- `FLW-UC02` [P1] Author edits a flow and preserves version history (FLW-R03, FLW-R04, FLW-R07)
  - Given an existing flow, when the author updates its modules, then a new immutable version is appended instead of overwriting prior versions
  - Given timeout 0 in the update, when it is saved, then the timeout is stored as unset
- `FLW-UC03` [P2] Operations team controls worker routing for a flow (FLW-R08, FLW-R09)
  - Given a flow tag and preserve_step_tags false, when it runs, then nested steps inherit the flow tag over their own tags
  - Given preserve_step_tags true and a step with its own tag, when it runs, then that step keeps its tag
  - Given dedicated_worker true and a non-admin author, when deployment is attempted, then permission is denied
- `FLW-UC04` [P2] Operator composes a flow only from authorized building blocks (FLW-R10)
  - Given compose-only rights and a flow containing unauthorized code or resources, when the operator saves it, then composition authorization rejects it
  - Given compose-only rights and dynamic dropdown code in the schema, when the operator saves it, then permission is denied
- `FLW-UC05` [P3] Workspace admin archives and later deletes an obsolete flow (FLW-R11, FLW-R12)
  - Given an active flow, when it is archived, then it can later be unarchived because archival is reversible
  - Given a deleted flow, when deletion commits, then its versions and drafts are represented in the trashbin payload

## jobs_queues (JOB) - Durable enqueueing, routing, claiming, cancellation, retry, completion and recovery of script and flow executions.
- **Job**: id, workspace_id, runnable_id, runnable_path, kind, script_lang, args, parent_job, root_job, flow_step_id, trigger, trigger_kind, permissioned_as, created_by, tag, priority, timeout, cache_ttl, concurrent_limit, concurrency_time_window_s, same_worker, created_at
- **QueueEntry**: id, workspace_id, scheduled_for, started_at, running, canceled_by, canceled_reason, suspend, suspend_until, tag, priority, worker, runnable_settings_handle
- **CompletedJob**: id, workspace_id, started_at, duration_ms, result, status, canceled_by, canceled_reason, flow_status, memory_peak, worker, completed_at, retries
- **JobPerms**: job_id, email, username, is_admin, is_operator, groups, folders, workspace_id, end_user_email, job_token_scopes
- States QueueEntry: queued -> running -> completed | canceled; queued -> suspended -> queued; running -> requeued_zombie -> running
- States CompletedJob: completion_recorded -> terminal_success | terminal_failure | terminal_canceled | terminal_skipped
- `JOB-R01` Pushing a job writes the job row, permission snapshot, runtime row and queue entry in one database transaction.
- `JOB-R02` A caller-supplied job id that already exists is rejected; otherwise the server generates a ULID-derived UUID for the job.
- `JOB-R03` A queue entry defaults scheduled_for to the current time and starts as not running unless an internal same-worker or pre-running path explicitly marks it running.
- `JOB-R04` Job arguments are serialized to jsonb only after stripping NUL escapes, and caller-controlled reserved module or temporary-script reference arguments are removed outside their legitimate preview context.
- `JOB-R05` A job token's effective scopes are the intersection of the runnable's scopes and the scope ceiling of the job or client that created it; a child can never widen its creator's token.
- `JOB-R06` Positive concurrency limits are active, while zero or negative limits are disabled; when a key is full the default action is to queue for a later slot, with an explicit fail mode failing immediately.
- `JOB-R07` Cancellation is rejected across workspaces and for future schedule ticks; cancellation of a job recursively marks descendants, including pending native retries, and force cancellation starts at the highest parent.
- `JOB-R08` Completing a job deletes its queue row and inserts or updates its completed row atomically; terminal status is canceled when cancellation exists, otherwise skipped, then success, otherwise failure.
- `JOB-R09` A running root flow or root flow preview with a positive timeout is canceled once started_at plus timeout has passed; single-step flows instead use their script timeout.
- `JOB-R10` A failed top-level script or hub script with retry attempts left enqueues a deterministic child retry after the policy delay, capped at 6 hours; cancellation, flow steps and exhausted attempts never retry.
- `JOB-R11` Retry constant attempts run first at their fixed delay, then exponential attempts use multiplier times seconds raised to the attempt exponent with optional bounded random jitter.
- `JOB-R12` A retry_if expression is evaluated against the failure result and job input; if it cannot be evaluated as true, no retry is enqueued.
- `JOB-R13` A non-flow job not pinned to the same worker whose runtime ping is stale beyond the zombie threshold is requeued up to 3 times, then completed as failure with the zombie reason.
- `JOB-R14` A same-worker job is not requeued after its worker dies; once the worker has no ping for 60 seconds, the job is failed as unrecoverable.
- `JOB-R15` On hosted cloud free usage, non-premium users and workspaces are limited to 1000 monthly executions and 1000 jobs in queue, excluding dependency-type jobs and privileged system identities.

**Stories:**
- `JOB-UC01` [P1] API client starts a script run and a worker completes it exactly once (JOB-R01, JOB-R02, JOB-R03, JOB-R08)
  - Given valid runnable input, when the client pushes the job, then job, permissions, runtime and queue rows exist after one commit
  - Given a due queue entry, when two workers poll concurrently, then only one claims it because locked rows are skipped
  - Given a successful execution, when the worker reports completion, then the queue row disappears and the completed status is success
- `JOB-UC02` [P1] Workspace member cancels a flow run and its children (JOB-R07, JOB-R08)
  - Given a running flow with child steps, when the member cancels it, then descendants are marked canceled before completion
  - Given a queue entry for a future cron tick, when cancellation is attempted, then the API tells the caller to cancel the schedule instead
  - Given a canceled execution, when completion is written, then its status is canceled even if the worker produced a result
- `JOB-UC03` [P1] Unreliable script benefits from bounded native retries (JOB-R10, JOB-R11, JOB-R12)
  - Given constant attempts 2 and seconds 30, when the first attempt fails, then retry attempt 1 is scheduled 30 seconds later
  - Given a retry_if expression evaluating false, when the script fails, then no retry is enqueued
  - Given a computed backoff above 6 hours, when the retry is scheduled, then the delay is capped at 6 hours
- `JOB-UC04` [P2] Operator observes recovery of a worker crash (JOB-R13, JOB-R14)
  - Given a non-flow job with no ping for more than 60 seconds, when the monitor runs, then it is requeued while fewer than 3 zombie restarts occurred
  - Given the third failed zombie restart, when the monitor runs again, then the job is completed as failure
  - Given a same-worker job whose worker is dead for 60 seconds, when the monitor runs, then it is failed rather than requeued
- `JOB-UC05` [P2] Team prevents concurrent executions of the same critical operation (JOB-R06)
  - Given concurrent_limit 1 on one concurrency key and one active execution, when another job is pulled, then it waits for a later slot by default
  - Given on_concurrency_limit fail, when the key is full, then the newly admitted attempt completes immediately as failed

## schedules (SCH) - Cron-driven recurring execution of scripts and flows with timezone resolution, pause, overlap control, retries and completion handlers.
- **Schedule**: workspace_id, path, schedule, timezone, enabled, script_path, is_flow, args, edited_by, edited_at, email, permissioned_as, error, on_failure, on_failure_times, on_failure_exact, on_failure_extra_args, on_recovery, on_recovery_times, on_recovery_extra_args, on_success, on_success_extra_args, retry, no_flow_overlap, tag, paused_until, cron_version, dynamic_skip, labels, late_run_streak, missed_occurrences, last_missed_at
- **ScheduledOccurrence**: job_id, schedule_path, runnable_path, scheduled_for, args, trigger_kind, parent_job
- States Schedule: disabled -> enabled -> disabled | paused | error; paused -> enabled
- States ScheduledOccurrence: queued -> running -> success | failure | canceled | skipped_overlap
- `SCH-R01` A schedule path is unique per workspace, and managed paths under the reserved ducklake-maintenance prefix cannot be created, edited, deleted or toggled through the schedule API.
- `SCH-R02` The cron expression is validated before create or edit is written, and the configured timezone is used to compute each next occurrence before it is stored in UTC.
- `SCH-R03` A schedule target must parse as a workspace script or flow path and is stored in canonical form without a leading slash.
- `SCH-R04` Schedules default to enabled on creation, but a schedule written into a fork workspace is always created disabled even if the request asked for enabled.
- `SCH-R05` In community edition, on_recovery and on_success handlers are rejected, and on_failure_times greater than 1 is rejected as enterprise-only.
- `SCH-R06` Retry JSON is parsed and validated before a schedule is saved; invalid retry configuration is rejected instead of failing every future tick.
- `SCH-R07` A dynamic skip handler must be an existing, non-archived, non-deleted script at schedule creation or edit time.
- `SCH-R08` When a dynamic skip handler exists, the occurrence runs it first with scheduled_for and continues only when the handler returns boolean true; any other result stops the occurrence.
- `SCH-R09` Enabling or disabling a schedule deletes its queued non-running top-level occurrences; enabling then immediately computes and pushes the next occurrence.
- `SCH-R10` Enabling a schedule resets late_run_streak, missed_occurrences and last_missed_at.
- `SCH-R11` A future occurrence is deduplicated by workspace, schedule path, exact UTC timestamp, target path and root schedule trigger; an already queued identical occurrence is not inserted again.
- `SCH-R12` A future paused_until moves the next computation to that instant; once paused_until is in the past it is cleared and scheduling resumes from now.
- `SCH-R13` With no_flow_overlap true, a scheduled flow stops successfully before step 0 when another running root job for the same schedule and target exists, then schedules the next iteration.
- `SCH-R14` Native retries of scheduled scripts carry the schedule trigger through the retry chain, but failure, success and recovery handlers run only from the terminal attempt.
- `SCH-R15` Missed chained occurrences are counted up to 1000 per detection pass, and a critical alert is raised when 3 consecutive runs start or finish late.

**Stories:**
- `SCH-UC01` [P1] Author schedules a script to run every day in a chosen timezone (SCH-R01, SCH-R02, SCH-R03, SCH-R04, SCH-R11)
  - Given a valid cron expression, timezone Europe/Paris and target path, when the author creates the schedule, then it is enabled by default outside forks
  - Given an invalid cron expression, when the author saves, then validation rejects it before insertion
  - Given the same occurrence timestamp is already queued, when the scheduler pushes again, then no duplicate job is inserted
- `SCH-UC02` [P1] Operator pauses and resumes a recurring schedule without stale pending jobs (SCH-R09, SCH-R10, SCH-R12)
  - Given a queued future occurrence, when the schedule is disabled, then that non-running occurrence is deleted
  - Given a future paused_until, when the next occurrence is computed, then it starts from the pause end instead of now
  - Given the schedule is re-enabled, when the update commits, then missed-run counters are reset
- `SCH-UC03` [P1] Long-running flow does not overlap with its next cron occurrence (SCH-R13)
  - Given no_flow_overlap true and an older occurrence still running, when the new flow reaches step 0, then it stops successfully with an overlap message
  - Given no other running occurrence, when the new flow reaches step 0, then normal step execution continues
- `SCH-UC04` [P2] Operations team conditionally skips occurrences with a dynamic handler (SCH-R07, SCH-R08)
  - Given a missing dynamic skip script, when the schedule is created, then validation rejects it
  - Given the handler returns false for one datetime, when that occurrence starts, then the target script or flow does not run
  - Given the handler returns true, when that occurrence starts, then the target runs with the schedule arguments
- `SCH-UC05` [P2] Schedule retries a flaky script without firing duplicate completion handlers (SCH-R06, SCH-R14)
  - Given a retry policy with attempts remaining, when a scheduled script fails, then a native retry is queued with the same schedule trigger
  - Given a non-terminal failed attempt, when it completes, then on_failure and on_recovery handlers are not fired
  - Given the terminal attempt succeeds, when it completes, then recovery or success handling evaluates the whole occurrence

## workers (WRK) - Worker processes, execution tags, dedicated routing, heartbeats, concurrency and operational safety limits.
- **Worker**: worker, worker_instance, worker_group, started_at, ping_at, ip, jobs_executed, custom_tags, dedicated_worker, wm_version, current_job_id, current_job_workspace_id, vcpus, memory, occupancy_rate, memory_usage, job_isolation, draining
- **WorkerGroup**: name, config, worker_tags, priority_tags, paused, fairness_reserve
- **WorkerTagAssignment**: job_id, tag, workspace_id, language, dedicated_worker, runnable_path
- States Worker: starting -> online -> draining | offline
- States WorkerTagAssignment: assigned -> claimed | waiting_for_tagged_worker
- `WRK-R01` A worker claims only due jobs whose tag belongs to one of its configured priority tag groups; empty tag groups are skipped and pull no work.
- `WRK-R02` Within a tag group the next job is chosen by descending priority with null priority last, then earliest scheduled_for, using a locked-row skip so concurrent workers do not claim the same row.
- `WRK-R03` Claiming a job atomically marks it running, preserves its first started_at, clears suspend_until, writes the claiming worker name and refreshes the runtime ping.
- `WRK-R04` Suspended flow jobs are polled before normal due jobs and become claimable only when their required resume count is satisfied or their suspend_until deadline has passed.
- `WRK-R05` Script jobs route by default to their language tag, flow-like jobs to flow, dependency jobs to dependency, and jobs without a language or specific kind to deno or other defaults.
- `WRK-R06` A runnable marked dedicated_worker routes to a workspace-and-path dedicated tag only when it has no restricted job token scopes; a restricted job intentionally runs on regular language workers.
- `WRK-R07` Only workspace admins can enable dedicated worker execution because dedicated processes start with a workspace admin token.
- `WRK-R08` Native mode forces 8 worker loops in one process; outside native mode NUM_WORKERS greater than 1 falls back to 1 unless an explicit unsafe acknowledgement is set.
- `WRK-R09` The standard worker loop sends a main-loop heartbeat about every 5 seconds carrying tags, resource capacity, occupancy, current job and jobs executed.
- `WRK-R10` The job execution timeout ceiling defaults to 900 seconds on hosted cloud and 604800 seconds (7 days) on self-hosted instances unless the environment overrides it.
- `WRK-R11` EXIT_AFTER_N_JOBS, when set positive, shuts the worker process down after that many main-loop jobs so the supervisor recreates it; zero or unset disables the behavior.
- `WRK-R12` Enterprise workspace fairness excludes workspaces representing at least 50 percent of worker activity over the rolling window from statistically selected pull queries, but falls back to capped work rather than idling workers.
- `WRK-R13` Worker identity is stable when WORKER_SUFFIX is configured; two processes must not share it because the suffix controls reclamation of the worker_ping row.

**Stories:**
- `WRK-UC01` [P1] Worker picks the highest-priority due job it can execute (WRK-R01, WRK-R02, WRK-R03)
  - Given two due jobs with priorities 10 and 1 in the worker tag, when the worker polls, then the priority 10 job is claimed first
  - Given two workers polling the same queue, when one row is locked, then the other worker skips it and claims another row
  - Given a job is claimed, when the update commits, then running is true and the worker field names the claimant
- `WRK-UC02` [P1] Administrator isolates a sensitive script on dedicated workers (WRK-R06, WRK-R07)
  - Given an unrestricted dedicated script, when it is pushed, then its queue tag is the workspace-specific dedicated tag
  - Given the same script with restricted job token scopes, when it is pushed, then it is routed to regular language workers instead
  - Given a non-admin author, when they attempt to deploy it as dedicated, then permission is denied
- `WRK-UC03` [P1] Operator understands worker capacity and liveness (WRK-R09, WRK-R13)
  - Given an online worker, when 5 seconds elapse, then a fresh ping row reports occupancy and current job metadata
  - Given a worker restarting with the same suffix, when it starts, then it reclaims its previous worker_ping row
- `WRK-UC04` [P2] Deployment chooses safe worker concurrency (WRK-R08)
  - Given native mode, when the process starts, then it uses 8 worker loops
  - Given NUM_WORKERS 4 outside native mode without acknowledgement, when the process starts, then it falls back to 1
- `WRK-UC05` [P2] Platform prevents one workspace from monopolizing enterprise workers (WRK-R12)
  - Given one overloaded workspace and eligible work elsewhere, when fairness selects the filtered query, then the overloaded workspace is excluded
  - Given only capped workspace jobs remain, when the filtered query finds nothing, then the worker uses the standard query rather than idling

## Non-functional
- `NF01` Queue claims use row locking with skipped locked rows so two workers cannot execute the same queue entry concurrently.
- `NF02` Scheduled occurrence timestamps are computed in the configured timezone and persisted in UTC.
- `NF03` Job completion moves the queue row and terminal metadata in one database transaction; a missing queue row makes completion fail instead of duplicating a terminal job.
- `NF04` Worker and job heartbeats are time-based; the default zombie threshold is 60 seconds when the environment does not override it.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit ebf7da7 on main; coverage is partial and centered on scripts, flows, jobs, schedules, workers and queues.
- `A02` Community-edition and enterprise-only branches are distinguished only where the extracted rules depend on them; plan administration itself is out of scope.
- `A03` Workspace custom roles are treated as capability sets; exact instance-defined role names are configuration data rather than fixed product roles.

## Constraints
- **team**: na: upstream is maintained by windmill-labs; the catalog team maintains this spec
- **deadline**: na: ongoing catalog curation with no fixed deadline
- **budget_monthly**: na: community edition self-hosts on one PostgreSQL database; only hosting for server and workers applies
- **infra_allowed**: ['one PostgreSQL database holding workspaces, runnables, jobs, queue entries and worker pings', 'server process exposing the HTTP API and web UI', 'one or more worker processes polling the same queue, differentiated by worker tags and groups', 'outbound network from workers to package registries, APIs and user script endpoints']
- **infra_forbidden**: ['external message broker such as RabbitMQ or Kafka as a required component', 'Kubernetes operator or service mesh as a hard requirement', 'mandatory managed object store for script artifacts', 'centralized multi-tenant SaaS control plane']

## Technical plan
- **language**: Rust (server, worker and shared crates)
- **runtime**: server process serving HTTP API + web UI; worker processes claiming jobs from the same PostgreSQL database
- **storage**: single PostgreSQL database: runnables, jobs, queue entries, schedules, worker pings
- **script_runtime**: Deno runtime executes deployed scripts; flow steps orchestrate nested jobs
- **queue_model**: transactional queue rows in PostgreSQL claimed with locked-row skipping (JOB-R01, WRK-R02)
- **deployment**: one binary per role (server, worker, worker-native); docker images and orchestration manifests are packaging only
- `D01` Queue lives as rows in the same PostgreSQL database instead of an external broker
  - because: JOB-R01 requires job, permissions, runtime and queue entry to commit in one transaction and WRK-R02 claims rows with locked-row skipping; constraints.infra_forbidden bars a mandatory message broker
  - rejected: Dedicated broker (RabbitMQ/Kafka) or separate queue service as the job backbone
  - accepted_loss: Queue throughput and observability are bounded by PostgreSQL polling instead of a push broker
  - revisit_when: Queue depth or claim latency exceeds what PostgreSQL row locking can sustain
- `D02` Scripts and flows are immutable versioned runnables with hash-addressed deployments
  - because: SCR-R01..SCR-R05 and FLW-R03 chain versions by parent hash under a linear lineage per path, giving reproducible runs and safe rollbacks
  - rejected: Mutable latest-only runnable records edited in place
  - accepted_loss: Every deploy appends a version row; storage grows with history
  - revisit_when: Retention or compaction of old versions becomes a product requirement
- `D03` Schedules are stored cron expressions evaluated by chained server-side ticks that push jobs
  - because: SCH-R02 stores UTC occurrences computed in the configured timezone and SCH-R11 deduplicates future ticks, avoiding a separate cron daemon
  - rejected: External cron triggering the API or a dedicated scheduler service
  - accepted_loss: Missed ticks depend on server liveness; SCH-R15 detects and alerts on late chains
  - revisit_when: Multi-instance deployments need leader-elected tick ownership

## Data model
- **ScriptVersion**: workspace_id, hash, path, parent_hashes, summary, description, content, lock, schema, language, kind, tag, archived, deleted, draft_only, concurrent_limit, concurrency_time_window_s, cache_ttl, dedicated_worker, priority, timeout, restart_unless_cancelled, concurrency_key, visible_to_runner_only, job_token_scopes, created_by, created_at
  - parent_hashes -> ScriptVersion (many-to-one)
  - path -> ScriptDraft (one-to-many)
- **ScriptDraft**: workspace_id, path, value, created_at, owner_email
  - path -> ScriptVersion (many-to-one)
- **Flow**: workspace_id, path, summary, description, value, schema, edited_by, edited_at, archived, extra_perms, dependency_job, draft_only, tag, dedicated_worker, timeout, visible_to_runner_only, concurrency_key, versions, on_behalf_of, labels, job_token_scopes
  - versions -> FlowVersion (one-to-many)
  - value -> FlowModule (one-to-many)
  - dependency_job -> Job (many-to-one)
- **FlowVersion**: id, workspace_id, path, value, schema, created_by, created_at
  - path -> Flow (many-to-one)
- **FlowModule**: id, value, retry, stop_after_if, input_transforms, tag_override, apply_preprocessor
  - flow_path -> Flow (many-to-one)
- **Job**: id, workspace_id, runnable_id, runnable_path, kind, script_lang, args, parent_job, root_job, flow_step_id, trigger, trigger_kind, permissioned_as, created_by, tag, priority, timeout, cache_ttl, concurrent_limit, concurrency_time_window_s, same_worker, created_at
  - parent_job -> Job (many-to-one)
  - root_job -> Job (many-to-one)
  - id -> QueueEntry (one-to-one)
  - id -> CompletedJob (one-to-one)
  - job_id -> JobPerms (one-to-one)
  - runnable_id -> ScriptVersion (many-to-one)
  - runnable_id -> Flow (many-to-one)
- **QueueEntry**: id, workspace_id, scheduled_for, started_at, running, canceled_by, canceled_reason, suspend, suspend_until, tag, priority, worker, runnable_settings_handle
  - id -> Job (one-to-one)
- **CompletedJob**: id, workspace_id, started_at, duration_ms, result, status, canceled_by, canceled_reason, flow_status, memory_peak, worker, completed_at, retries
  - id -> Job (one-to-one)
- **JobPerms**: job_id, email, username, is_admin, is_operator, groups, folders, workspace_id, end_user_email, job_token_scopes
  - job_id -> Job (many-to-one)
- **Schedule**: workspace_id, path, schedule, timezone, enabled, script_path, is_flow, args, edited_by, edited_at, email, permissioned_as, error, on_failure, on_failure_times, on_failure_exact, on_failure_extra_args, on_recovery, on_recovery_times, on_recovery_extra_args, on_success, on_success_extra_args, retry, no_flow_overlap, tag, paused_until, cron_version, dynamic_skip, labels, late_run_streak, missed_occurrences, last_missed_at
  - script_path -> ScriptVersion (many-to-one)
  - script_path -> Flow (many-to-one)
  - schedule_path -> ScheduledOccurrence (one-to-many)
  - dynamic_skip -> Job (one-to-many)
- **ScheduledOccurrence**: job_id, schedule_path, runnable_path, scheduled_for, args, trigger_kind, parent_job
  - job_id -> Job (many-to-one)
  - schedule_path -> Schedule (many-to-one)
  - parent_job -> Job (many-to-one)
- **Worker**: worker, worker_instance, worker_group, started_at, ping_at, ip, jobs_executed, custom_tags, dedicated_worker, wm_version, current_job_id, current_job_workspace_id, vcpus, memory, occupancy_rate, memory_usage, job_isolation, draining
  - worker_group -> WorkerGroup (many-to-one)
  - current_job_id -> Job (many-to-one)
- **WorkerGroup**: name, config, worker_tags, priority_tags, paused, fairness_reserve
  - worker_group -> Worker (one-to-many)
- **WorkerTagAssignment**: job_id, tag, workspace_id, language, dedicated_worker, runnable_path
  - job_id -> Job (many-to-one)

## Contracts
- Contract `api_push_job` [http] api_clients -> jobs_queues (JOB-R01, JOB-R02, JOB-R03, JOB-R04, JOB-R05)
  - idempotency: caller-supplied job ids are rejected on collision; JOB-R02 generates a ULID-derived UUID otherwise (JOB-R02)
- Contract `worker_claim_complete` [queue] jobs_queues -> workers (JOB-R08, JOB-R13, JOB-R14, WRK-R01, WRK-R02, WRK-R03, WRK-R09)
  - idempotency: claim marks the queue row running atomically under locked-row skip so two workers cannot run the same entry; completion deletes the queue row and writes the terminal row in one transaction (JOB-R08, WRK-R02, WRK-R03)
  - on_failure: stale worker pings trigger zombie requeue up to 3 times then failure; same-worker jobs fail unrecoverable after 60s without ping (JOB-R13, JOB-R14)
- Contract `schedule_tick` [job] schedules -> jobs_queues (SCH-R02, SCH-R03, SCH-R04, SCH-R09, SCH-R11, SCH-R13, SCH-R14)
  - idempotency: future occurrences are deduplicated by workspace, path, exact UTC timestamp and target; disabling a schedule deletes its queued non-running occurrences (SCH-R09, SCH-R11)
  - on_failure: invalid cron or retry config is rejected before save; native retries carry the schedule trigger and handlers fire only on terminal attempts (SCH-R06, SCH-R14)
- Contract `flow_dependency_deploy` [job] flows -> jobs_queues (FLW-R03, FLW-R04, FLW-R05)
  - idempotency: each deploy appends an immutable flow_version and stores its dependency job id before the deployment transaction commits (FLW-R03, FLW-R04)
  - on_failure: dependency job insertion failure rolls back the whole flow deployment (FLW-R04)
- Contract `worker_ping` [job] workers -> workers (WRK-R09, WRK-R10, WRK-R13)
  - idempotency: heartbeats refresh the worker_ping row keyed by stable worker suffix identity (WRK-R09, WRK-R13)
  - on_failure: stale pings mark the worker offline; its jobs are requeued or failed by the zombie monitor (JOB-R13, JOB-R14)

---
Gate status: OK
