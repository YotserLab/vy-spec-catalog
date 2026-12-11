# Spec (generated; do not edit)

**Self-hosted continuous integration system that runs pipelines of jobs triggered by resource versions, so teams automate build, test and deploy workflows on their own infrastructure.**  (size L)

**Users:** developer: Team member who authors pipeline configs and triggers or watches builds; admin: Platform operator who manages teams, auth and the cluster of workers

**Scope:** Pipelines declared as YAML and pushed via the fly CLI or API; Jobs composed of ordered steps (get, put, task, do) with inputs and outputs; Resources that check external sources for new versions and trigger builds; Builds with statuses, retries, abort, logs and artifact passing; Credential interpolation into configs without storing plaintext secrets; Teams with per-provider authorization and visibility policies

**Out of scope:** Built-in notification channels (email, Slack, webhooks to chat); Hosting of the Concourse server itself (deployment is the operator's concern); External resource implementations (git, s3, docker registry are separate repos); The web UI details and the worker/tsa runtime internals; Managed SaaS offering and billing

## pipelines (PIP) - Pipeline lifecycle - configuration set, pause, archive, rename and grouping of resources and jobs.
- **Pipeline**: id, name, instance_vars, paused, paused_by, archived, groups, team_name, last_updated
- **PipelineConfig**: name, jobs, resources, resource_types, groups, display
- States Pipeline: active -> paused -> active | archived
- `PIP-R01` A pipeline is identified by its name plus optional instance variables; each instance combination is a separate pipeline.
- `PIP-R02` Setting a pipeline replaces the whole config atomically; on validation failure the previous config stays untouched.
- `PIP-R03` Pipeline names and resource/job names must be valid identifiers and must be unique within the pipeline config.
- `PIP-R04` A paused pipeline stops scheduling new builds and resource checks, but running builds continue and existing builds stay readable.
- `PIP-R05` Archiving a pipeline is a soft hide; an archived pipeline cannot run builds until it is unarchived or re-set.
- `PIP-R06` Renaming a pipeline keeps its config and build history but changes its URL identity.
- `PIP-R07` Every resource and job belongs to exactly one pipeline of one team; cross-team references are rejected at set time.
- `PIP-R08` A pipeline may declare groups that organize its jobs and resources in listings.
- `PIP-R09` A pipeline may declare custom resource_types, which are resources used to fetch other resource implementations.
- `PIP-R10` A resource inside a config may opt into webhooks by declaring webhook_token; token-protected endpoints trigger checks.
- `PIP-R11` The set_pipeline step inside a job can update its own pipeline config during a build.
- `PIP-R12` Invalid or partial configs surface per-field validation errors to the caller and are never partially applied.

**Stories:**
- `PIP-UC01` [P1] Developer pushes a pipeline config and it becomes active (PIP-R01, PIP-R02, PIP-R12)
  - Given an existing pipeline, when the developer sets a valid new config, then the new config replaces the old one
  - Given a config with an invalid step, when the developer sets it, then the previous config remains and validation errors are returned
- `PIP-UC02` [P1] Developer pauses a pipeline to stop new work (PIP-R04)
  - Given an active pipeline with running builds, when it is paused, then running builds finish but no new builds or checks are scheduled
- `PIP-UC03` [P2] Developer renames or archives a pipeline (PIP-R05, PIP-R06)
  - Given an active pipeline, when it is renamed, then its history is preserved under the new name
  - Given an archived pipeline, when it is unarchived, then it can schedule builds again
- `PIP-UC04` [P3] A build updates its own pipeline via set_pipeline (PIP-R11)
  - Given a job with a set_pipeline step, when the build runs it, then the pipeline config is updated from the produced file

## jobs (JOB) - Job configuration - plan steps, inputs/outputs, scheduling constraints and lifecycle hooks.
- **Job**: id, name, paused, disable_manual_trigger, disable_reruns, serial, serial_groups, max_in_flight, interruptible
- **JobInput**: name, resource, trigger, passed, version, params, tags
- **JobOutput**: name, resource, version, params, tags
- **Step**: do, get, put, task, set_pipeline, load_var, across
- States Job: active -> paused -> active
- `JOB-R01` A job is a named sequence of steps inside a pipeline; steps run in order inside one build.
- `JOB-R02` A get step fetches a resource version into the build workspace; a put step publishes artifacts back to a resource.
- `JOB-R03` A task step runs a container executing a script with params, inputs and optional outputs and caches.
- `JOB-R04` A do step nests sub-steps and supports in_parallel, in_sequence and across constructs.
- `JOB-R05` Job inputs declare which resources feed the job; trigger: true inputs schedule builds when new versions arrive.
- `JOB-R06` An input may restrict versions via passed constraints, a pinned version or every/latest semantics.
- `JOB-R07` Job outputs pass artifacts or version info to other jobs through named output mappings.
- `JOB-R08` max_in_flight limits concurrent builds of the job; 'all' removes the limit and the default caps concurrency.
- `JOB-R09` serial or serial_groups make builds of the job (or group) run one at a time in queue order.
- `JOB-R10` interruptible builds may be preempted when a higher-priority build needs the resource; non-interruptible builds run to completion.
- `JOB-R11` Lifecycle hooks on_success, on_failure, on_abort, on_error and ensure run steps conditioned on build outcome; ensure always runs.
- `JOB-R12` disable_manual_trigger forbids triggering the job by hand; disable_reruns forbids rerunning its builds.
- `JOB-R13` A paused job does not schedule new builds, including scheduler-triggered ones.
- `JOB-R14` load_var and across steps inject variable values or fan out over parameter combinations at runtime.

**Stories:**
- `JOB-UC01` [P1] Developer defines a job that builds, tests and deploys on new input versions (JOB-R01, JOB-R02, JOB-R03, JOB-R04, JOB-R05)
  - Given a job with get, task and put steps, when a new input version arrives, then a build runs the steps in order
  - Given trigger: false on all inputs, when a version arrives, then no build is scheduled automatically
- `JOB-UC02` [P1] Developer triggers a job manually (JOB-R12, JOB-R13)
  - Given an active job without disable_manual_trigger, when the user triggers it, then a new build is created
  - Given disable_manual_trigger: true, when the user tries to trigger it, then the action is rejected
- `JOB-UC03` [P2] Builds respect concurrency and ordering limits (JOB-R08, JOB-R09)
  - Given max_in_flight 1, when two builds are pending, then only one runs at a time
  - Given serial_groups shared by two jobs, when both have pending builds, then they queue behind each other
- `JOB-UC04` [P2] Hooks run on build outcomes (JOB-R11)
  - Given a failing job with on_failure hook, when a build fails, then the hook step runs
  - Given a job with ensure hook, when a build aborts, then the ensure step still runs

## builds (BLD) - Build lifecycle - statuses, scheduling, abort, rerun, logs and artifacts.
- **Build**: id, job_id, status, created_at, scheduled_at, start_time, end_time, rerun_of, rerun_number
- **BuildStep**: name, state, exit_status, error, logs
- **Artifact**: name, path, build_id
- States Build: pending -> started -> succeeded | failed | errored | aborted
- `BLD-R01` A build belongs to exactly one job and executes that job's plan steps in order.
- `BLD-R02` A build stays pending until its declared inputs have checked versions available; manual builds may wait for all inputs.
- `BLD-R03` Terminal states are succeeded, failed, errored and aborted; only succeeded builds produce usable output artifacts.
- `BLD-R04` A failed build means a step exited non-zero or a step errored at runtime; an errored build means the system itself failed.
- `BLD-R05` Aborting a pending build cancels it before start; aborting a started build signals running containers to stop.
- `BLD-R06` Rerunning a build creates a new build copying the original inputs and plan; rerun builds track their lineage.
- `BLD-R07` disable_reruns on the job rejects rerun attempts on its builds.
- `BLD-R08` Build logs are streamed per step and are retained according to the job's build log retention policy.
- `BLD-R09` Build artifacts are named outputs produced by task steps and get/put steps, downloadable while the build is retained.
- `BLD-R10` A manually triggered build is marked as such and typically waits for all inputs rather than only triggering ones.
- `BLD-R11` Builds of a paused pipeline or paused job are not scheduled, but already pending builds may still run.
- `BLD-R12` Each step tracks its own state (running, succeeded, failed, aborted, errored) shown in the build UI.

**Stories:**
- `BLD-UC01` [P1] Developer watches a build go from pending to success (BLD-R01, BLD-R02, BLD-R03, BLD-R08)
  - Given a scheduled build, when inputs resolve, then it starts and streams step logs until it succeeds or fails
- `BLD-UC02` [P1] Developer aborts a stuck build (BLD-R05)
  - Given a running build, when the developer aborts it, then its status becomes aborted and containers are stopped
- `BLD-UC03` [P1] Developer reruns a failed build (BLD-R06, BLD-R07)
  - Given a failed build, when the developer reruns it, then a new build with the same inputs is created
- `BLD-UC04` [P2] Developer downloads build artifacts (BLD-R03, BLD-R09)
  - Given a succeeded build with outputs, when the developer downloads them, then the artifacts are returned

## resources (RES) - Resources - versioned external data sources checked for new versions, pinned or web-hook triggered.
- **Resource**: name, type, source, check_every, webhook_token, pinned_version, pinned_in_config, last_checked
- **ResourceType**: name, type, source, defaults, privileged, check_every
- **Version**: key-value metadata pairs discovered by check
- `RES-R01` A resource is a named source of versioned data declared in a pipeline config with type and source params.
- `RES-R02` Resource checking runs on the check_every interval or when triggered manually or via a matching webhook.
- `RES-R03` Each check discovers versions; new versions not seen before become candidates for job inputs.
- `RES-R04` A resource may pin a version, either in config (version field) or via pin/unpin API actions with a comment.
- `RES-R05` A pinned version blocks automatic version advancement until unpinned.
- `RES-R06` A resource with webhook_token exposes an authenticated endpoint that triggers a check on matching token.
- `RES-R07` Resources may be marked public so unauthenticated users can see versions and trigger checks.
- `RES-R08` resource_types in a config define custom resource implementations fetched as themselves are resources.
- `RES-R09` Custom resource types can chain - a type may itself depend on another custom type down to a base type.
- `RES-R10` get steps in builds fetch a chosen version of a resource into the workspace as files.
- `RES-R11` put steps write artifacts back to the resource, creating or updating the remote source.
- `RES-R12` Resource check timeouts and intervals are configurable per resource via check_timeout and check_every.
- `RES-R13` Versions carry metadata key-value pairs produced by the resource's check, usable in job version constraints.

**Stories:**
- `RES-UC01` [P1] Developer pins a resource to reproduce a build (RES-R04, RES-R05)
  - Given a resource tracking a git repo, when the developer pins commit abc, then builds keep using that version until unpinned
- `RES-UC02` [P1] New versions trigger downstream jobs (RES-R02, RES-R03, RES-R13)
  - Given a job with trigger: true input on the resource, when a check finds a new version, then a build is scheduled
- `RES-UC03` [P2] Developer triggers an immediate check via webhook (RES-R06, RES-R12)
  - Given a resource with webhook_token, when an authenticated request hits its webhook endpoint, then a check runs

## credentials (VAR) - Credential variables - interpolation of secret references into configs, var sources and log redaction.
- **Variable**: path, value, source, redacted
- **VarSource**: type, config, lookup_params
- `VAR-R01` Config values may embed variable references in ((path.to.var)) syntax, resolved before use.
- `VAR-R02` Variable paths are hierarchical and may be prefixed per pipeline/team/global scope.
- `VAR-R03` Secrets are fetched from configured var sources (vault, credential managers, env, files) at runtime.
- `VAR-R04` Resolved secret values are redacted from build logs, events and API responses.
- `VAR-R05` Pipeline configs never store plaintext secret values; only variable references are persisted.
- `VAR-R06` Missing variables cause the referencing step or config to fail with a clear error, not silent empty strings.
- `VAR-R07` Credential lookups may be cached briefly to reduce load on external secret managers.
- `VAR-R08` The load_var step injects variable values into the build runtime as local variables.
- `VAR-R09` Variables may be marked non-secret and shown in clear where configured to do so.
- `VAR-R10` Variable resolution happens recursively, so a fetched secret can itself contain references.

**Stories:**
- `VAR-UC01` [P1] Developer uses a secret in a task without storing it (VAR-R01, VAR-R03, VAR-R05)
  - Given a task param password: ((vault.password)), when the build runs, then the value is fetched and injected
- `VAR-UC02` [P1] Secrets never leak into logs (VAR-R04)
  - Given a task that echoes a secret variable, when the build runs, then the log shows the redacted placeholder
- `VAR-UC03` [P2] Missing variable fails fast (VAR-R06)
  - Given a config referencing an undefined variable, when it is evaluated, then an error names the missing path

## auth-teams (TEAM) - Teams and authorization - team-scoped pipelines, auth providers and visibility policies.
- **Team**: id, name, auth_providers, member_users, member_groups
- **User**: username, provider
- **AuthProvider**: type, config
- `TEAM-R01` Every pipeline, resource, job and build belongs to exactly one team.
- `TEAM-R02` Team membership comes from configured auth providers mapping users and groups.
- `TEAM-R03` A team auth config must declare at least one user or group; empty auth configs are rejected.
- `TEAM-R04` Access is checked per team resource: non-members cannot read or mutate another team's pipelines.
- `TEAM-R05` Pipelines and resources may be marked public, exposing read access without authentication.
- `TEAM-R06` Jobs and resources may also be marked public individually within a private pipeline.
- `TEAM-R07` Auth supports pluggable providers (basic auth, OAuth, OIDC) configured per instance.
- `TEAM-R08` An authenticated user sees only pipelines of teams they belong to, plus public ones.
- `TEAM-R09` Only team members (or public access) can trigger builds, pin resources or change configs.
- `TEAM-R10` Admin-level access allows managing teams, auth config and instance-wide settings.
- `TEAM-R11` The fly CLI and API authenticate via tokens or basic auth obtained through the auth flow.
- `TEAM-R12` Anonymous requests to non-public resources are rejected with an authentication challenge.

**Stories:**
- `TEAM-UC01` [P1] Developer accesses only their team's pipelines (TEAM-R01, TEAM-R04, TEAM-R08)
  - Given two teams with pipelines, when a member of team A logs in, then only team A pipelines appear
- `TEAM-UC02` [P1] Admin exposes a public pipeline (TEAM-R05)
  - Given a public pipeline, when an anonymous user opens it, then it is readable without login
- `TEAM-UC03` [P2] Admin configures team membership via provider groups (TEAM-R02, TEAM-R03)
  - Given a team with a GitHub OAuth group mapping, when a user in that group logs in, then they see the team's pipelines

## Non-functional
- `NF01` A pipeline config of up to a few hundred steps validates and sets in under a few seconds; builds stream logs in near real time.
- `NF02` Secrets and credential values are never stored in pipeline configs and are redacted from build logs and API responses.
- `NF03` The ATC, database and workers are horizontally scalable; only the database is a single point of coordination.

## Assumptions (assumed, not confirmed)
- `A01` Spec covers the community edition behavior; commercial extensions (if any) are ignored.
- `A02` Coverage is partial - worker/container runtime and artifact streaming internals are out of detail.
- `A03` Authentication providers are pluggable; only the generic team auth-config model is specified.

## Constraints
- **team**: Concourse open-source maintainers and self-hosting platform operators
- **deadline**: na: rolling community releases without fixed deadlines
- **budget_monthly**: na: open-source project; operators fund their own Postgres and worker hosts
- **infra_allowed**: ['go', 'postgresql', 'docker', 'linux-vm', 'elm']
- **infra_forbidden**: []

## Technical plan
- **backend**: Go monorepo (atc API server, tsa, vars credential interpolation, fly CLI)
- **database**: PostgreSQL via lib/pq
- **web_ui**: Elm single-page app served by the ATC
- **workers**: Garden-run worker containers executing job steps
- `D01` Single PostgreSQL database as the coordination point
  - because: NF03 states only the database is a single point of coordination; rejected multi-master stores; accepted_loss: Postgres is a SPOF; revisit_when: clustering demands change
  - rejected: multi-master or distributed coordination stores
  - accepted_loss: Postgres availability bounds the whole system
  - revisit_when: HA requirements outgrow a single database
- `D02` Whole-pipeline YAML configs replaced atomically via fly or API
  - because: PIP-R02 keeps the previous config untouched on validation failure; rejected incremental patching; accepted_loss: large configs rewrite fully on each set; revisit_when: config size becomes a bottleneck
  - rejected: incremental per-resource config patching
  - accepted_loss: every set rewrites the whole config
  - revisit_when: pipeline configs grow very large
- `D03` Secrets resolved at runtime from var sources and never persisted
  - because: NF02 and VAR-R05 keep plaintext secrets out of configs; rejected storing encrypted secrets in the database; accepted_loss: dependency on external vaults and credential managers; revisit_when: the var-source ecosystem changes
  - rejected: persisting encrypted secret values in the database
  - accepted_loss: runtime lookups depend on external secret managers
  - revisit_when: var-source integrations change
- `D04` Resource checks plus token-protected webhooks drive version discovery
  - because: RES-R02 and RES-R06 trigger checks on interval, manually or via webhook; rejected polling-only discovery; accepted_loss: webhook endpoints need token management; revisit_when: check load grows
  - rejected: polling-only version discovery
  - accepted_loss: webhook tokens must be managed per resource
  - revisit_when: check volume makes polling dominant

## Data model
- **Team**: id: uuid, name: string, auth_providers: map[], member_users: string[], member_groups: string[]
  - team_name -> Pipeline (one-to-many)
- **User**: username: string, provider: string
  - provider -> AuthProvider (many-to-one)
- **AuthProvider**: type: enum, config: map
- **Build**: id: uuid, job_id: uuid, status: enum, created_at: timestamp, scheduled_at: timestamp, start_time: timestamp, end_time: timestamp, rerun_of: uuid, rerun_number: int
  - job_id -> Job (many-to-one)
  - rerun_of -> Build (many-to-one)
- **BuildStep**: name: string, state: enum, exit_status: int, error: string, logs: string
  - name -> Build (many-to-one)
- **Artifact**: name: string, path: string, build_id: uuid
  - build_id -> Build (many-to-one)
- **Variable**: path: string, value: string, source: string, redacted: bool
  - source -> VarSource (many-to-one)
- **VarSource**: type: enum, config: map, lookup_params: map
- **Job**: id: uuid, name: string, paused: bool, disable_manual_trigger: bool, disable_reruns: bool, serial: bool, serial_groups: string[], max_in_flight: int, interruptible: bool
  - name -> Pipeline (many-to-one)
  - job_id -> Build (one-to-many)
  - name -> JobInput (one-to-many)
  - name -> JobOutput (one-to-many)
  - name -> Step (one-to-many)
- **JobInput**: name: string, resource: string, trigger: bool, passed: string[], version: string, params: map, tags: string[]
  - resource -> Resource (many-to-one)
  - name -> Job (many-to-one)
- **JobOutput**: name: string, resource: string, version: string, params: map, tags: string[]
  - resource -> Resource (many-to-one)
  - name -> Job (many-to-one)
- **Step**: do: map, get: map, put: map, task: map, set_pipeline: map, load_var: map, across: map
  - name -> Job (many-to-one)
- **Pipeline**: id: uuid, name: string, instance_vars: map, paused: bool, paused_by: string, archived: bool, groups: string[], team_name: string, last_updated: timestamp
  - team_name -> Team (many-to-one)
  - name -> PipelineConfig (one-to-one)
  - name -> Job (one-to-many)
  - name -> Resource (one-to-many)
- **PipelineConfig**: name: string, jobs: map[], resources: map[], resource_types: map[], groups: string[], display: map
  - name -> Pipeline (one-to-one)
- **Resource**: name: string, type: string, source: map, check_every: duration, webhook_token: string, pinned_version: string, pinned_in_config: bool, last_checked: timestamp
  - type -> ResourceType (many-to-one)
  - name -> Pipeline (many-to-one)
  - name -> Version (one-to-many)
- **ResourceType**: name: string, type: string, source: map, defaults: map, privileged: bool, check_every: duration
  - type -> ResourceType (many-to-one)
- **Version**: key_value_metadata: map
  - name -> Resource (many-to-one)

## Contracts
- Contract `atc-api` [http] pipelines -> jobs -> builds -> resources -> auth-teams -> fly-cli -> atc-web-ui (P, I, P, -, R, 0, 2, ,,  , P, I, P, -, R, 1, 2, ,,  , T, E, A, M, -, R, 0, 4, ,,  , T, E, A, M, -, R, 0, 8, ,,  , T, E, A, M, -, R, 1, 1)
  - idempotency: pipeline set is atomic and idempotent per config (PIP-R02)
- Contract `resource-check` [job] resources -> jobs -> resource-implementations (R, E, S, -, R, 0, 2, ,,  , R, E, S, -, R, 0, 3, ,,  , R, E, S, -, R, 1, 2, ,,  , R, E, S, -, R, 1, 3)
  - idempotency: checks discover versions idempotently; pinned versions block advancement (RES-R04, RES-R05)
  - on_failure: failed checks retry on the next check_every interval or manual trigger; timeouts configurable per resource
- Contract `resource-webhook` [http] resources -> webhook-senders (R, E, S, -, R, 0, 6, ,,  , P, I, P, -, R, 1, 0)
  - idempotency: token-protected endpoint triggers a check on matching token (RES-R06)
- Contract `build-scheduling` [job] jobs -> builds (J, O, B, -, R, 0, 1, ,,  , J, O, B, -, R, 0, 5, ,,  , J, O, B, -, R, 0, 8, ,,  , J, O, B, -, R, 0, 9, ,,  , J, O, B, -, R, 1, 1, ,,  , B, L, D, -, R, 0, 1, ,,  , B, L, D, -, R, 0, 3)
  - idempotency: one build per trigger; max_in_flight and serial groups bound concurrency (JOB-R08, JOB-R09)
  - on_failure: builds end failed, errored or aborted with per-step state; hooks run on outcome
- Contract `credential-interpolation` [job] credentials -> jobs -> pipelines (V, A, R, -, R, 0, 1, ,,  , V, A, R, -, R, 0, 4, ,,  , V, A, R, -, R, 0, 5, ,,  , V, A, R, -, R, 0, 6, ,,  , V, A, R, -, R, 0, 8)
  - idempotency: resolution is recursive and cached briefly per lookup (VAR-R07, VAR-R10)
  - on_failure: missing variables fail the referencing step with a clear error (VAR-R06); secrets stay redacted
- Contract `artifact-streaming` [http] builds -> fly-cli -> atc-web-ui (B, L, D, -, R, 0, 8, ,,  , B, L, D, -, R, 0, 9, ,,  , B, L, D, -, R, 1, 2)
  - idempotency: artifacts downloadable while the build is retained (BLD-R09)
- Contract `set-pipeline-step` [http] jobs -> pipelines (P, I, P, -, R, 1, 1, ,,  , P, I, P, -, R, 0, 2)
  - idempotency: same atomic whole-config replacement as the API (PIP-R02)
- Contract `auth-flow` [http] auth-teams -> oauth-providers -> oidc-providers -> fly-cli (T, E, A, M, -, R, 0, 7, ,,  , T, E, A, M, -, R, 1, 1, ,,  , T, E, A, M, -, R, 1, 2)
  - idempotency: tokens or basic auth obtained through the configured provider flow (TEAM-R11)

---
Gate status: OK
