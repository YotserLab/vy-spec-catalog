# Spec (generated; do not edit)

**Self-hosted automation server that schedules builds of configured jobs on controller and agent nodes.**  (size L)

**Users:** developer: User who configures jobs and triggers, watches and inspects builds; administrator: Instance administrator who manages nodes, security settings and global configuration; anonymous: Unauthenticated visitor evaluated by the configured authorization strategy; agent: Build executor node (master or remote) that executes job steps on behalf of queued work

**Scope:** freestyle and SCM-backed jobs with sequential builds and a bounded result history; controller-wide build queue with nodes, executors, labels, quiet period and resource constraints; triggers: cron-like timer schedule and SCM revision polling that schedule builds; authentication via pluggable security realms and authorization via permission scopes and strategies; build results, abort and cause tracking per build

**Out of scope:** plugin-provided features: Pipeline/workflow jobs, credentials store, artifact archiving, notifiers, LDAP/SSO specifics, matrix/role authorization strategies; the Jenkins web UI (Jelly) and CLI client behavior beyond the authentication contract; agent launch protocol (JNLP, SSH, inbound TCP) internals; view/dashboard configuration and folder organization plugins; build step implementations (shell, batch, Maven) beyond the build-step contract

## jobs (JOB) - Freestyle and SCM-backed jobs that schedule sequential builds with results, causes, parameters and bounded history on the controller.
- **Job**: name, disabled, concurrent_build, buildable, quiet_period
- **Build**: number, result, cause, parameters, timestamp, duration
- States Build: building -> success | unstable | failure | not_built | aborted
- `JOB-R01` A freestyle job runs a configured sequence of build steps against a checked-out workspace; other job types such as Pipeline are provided by plugins and follow the same build contract.
- `JOB-R02` Each build of a job receives a sequential build number and is stored in its own per-number directory under the job.
- `JOB-R03` Every build ends in exactly one result - SUCCESS, UNSTABLE, FAILURE, NOT_BUILT or ABORTED - and combining a build result with a worse result yields the worse one.
- `JOB-R04` A running build can be aborted, which records ABORTED as its result while keeping the build record browsable.
- `JOB-R05` A disabled job does not schedule or run new builds, and its existing builds remain readable.
- `JOB-R06` Old builds are discarded according to the job's configured retention policy so build history stays bounded.
- `JOB-R07` A parameterized build accepts user-supplied parameters that are validated at submission and recorded in the build metadata.
- `JOB-R08` Every build records its cause - the user, timer, SCM poll or upstream build that triggered it - shown in build history.
- `JOB-R09` An SCM-backed job builds only when the repository revision detected by polling or push differs from the last built revision.
- `JOB-R10` A job may allow concurrent builds; when disabled, a new build waits until the running build finishes.
- `JOB-R11` Deleting a job deletes its entire build history; disabling a job is the reversible alternative.
- `JOB-R12` A finished build can trigger downstream jobs through the dependency graph so dependent work runs after upstream success.

**Stories:**
- `JOB-UC01` [P1] Developer triggers a freestyle build and watches it complete with a result (JOB-R01, JOB-R02, JOB-R03, JOB-R08)
  - Given a configured freestyle job, when a developer clicks build, then a new sequential build runs its steps and records SUCCESS or FAILURE
  - Given a finished build, when history is viewed, then the build number, result, duration and cause are shown
- `JOB-UC02` [P1] CI pipeline rebuilds automatically when SCM polling detects a new revision (JOB-R09, TRG-R03, JOB-R08)
  - Given an SCM-backed job with polling enabled, when the remote repository gains a new commit, then a build is scheduled with an SCM trigger cause
  - Given the same revision is polled again, when no change is detected, then no build is scheduled
- `JOB-UC03` [P2] Administrator disables a noisy job without losing history (JOB-R05, JOB-R11)
  - Given an enabled job with builds, when the administrator disables it, then no new builds run but history remains browsable
  - Given a disabled job, when its triggers fire, then builds are not scheduled
- `JOB-UC04` [P2] Developer aborts a stuck build (JOB-R04, JOB-R03)
  - Given a running build, when the developer aborts it, then the build stops and its result is recorded as ABORTED

## queue (QUE) - Controller-wide build queue that assigns queued work to executors on nodes filtered by labels, mode and resource constraints.
- **QueueItem**: task, why_blocked, quiet_period_remaining
- **Node**: name, mode, num_executors, labels, offline
- **Executor**: idle, current_executable, node
- States QueueItem: waiting -> assigned | cancelled
- States Executor: idle -> busy -> idle
- `QUE-R01` Work is submitted to a single controller-wide queue and waits until an executor on a compatible node becomes free.
- `QUE-R02` Each node declares a number of executors, and each executor runs at most one build at a time.
- `QUE-R03` A node can be taken offline or disabled, which removes it from scheduling until it is re-enabled.
- `QUE-R04` Labels declared on nodes restrict which jobs may run on them; a job whose required labels match no online node stays queued.
- `QUE-R05` A queued item can declare a quiet period that delays assignment so rapid repeated submissions can coalesce.
- `QUE-R06` A queued item can be cancelled before it starts, removing it without producing a build.
- `QUE-R07` Queued work can declare resource requirements that block assignment until the required resources are free.
- `QUE-R08` An offline node's executors report no capacity, so queue items assigned to it show a blockage reason instead of failing silently.
- `QUE-R09` The built-in node acts as the controller's own executor pool and follows the same executor and label rules as remote nodes.
- `QUE-R10` When several items are queued, the configured queue ordering decides which eligible item is assigned first.

**Stories:**
- `QUE-UC01` [P1] Build waits in queue until an executor frees up (QUE-R01, QUE-R02)
  - Given all executors busy, when a build is triggered, then it waits in the queue with a visible blockage reason
  - Given an executor finishes, when the queue is processed, then the waiting build is assigned and starts
- `QUE-UC02` [P1] Job pinned to a label only runs on matching agents (QUE-R04, QUE-R09)
  - Given a job requiring label docker and a node labeled docker online, when the job is queued, then it is assigned to that node
  - Given no online node has the label, when the job is queued, then it stays queued until a matching node joins
- `QUE-UC03` [P2] Administrator drains a node for maintenance (QUE-R03, QUE-R08)
  - Given a node with running and queued builds, when the administrator takes it offline, then no new builds are assigned to it
  - Given the node is re-enabled, when executors reconnect, then queued eligible builds resume scheduling
- `QUE-UC04` [P3] Developer cancels a queued build before it starts (QUE-R06)
  - Given a build waiting in the queue, when the developer cancels it, then it is removed and no build record is created

## triggers (TRG) - Per-job triggers - cron-like timer schedule and SCM revision polling - that schedule builds and record the cause.
- **Trigger**: spec, job, enabled
- **SCMState**: revision, branch, last_poll
- States Trigger: configured -> firing -> idle
- `TRG-R01` A trigger attaches to a job and is evaluated by the controller on a periodic schedule rather than on external push events.
- `TRG-R02` A timer trigger fires at times defined by a cron-like spec and records a timer cause on the scheduled build.
- `TRG-R03` An SCM trigger polls the job's source control on its schedule and schedules a build only when the detected revision changed since the last poll.
- `TRG-R04` A trigger spec that cannot be parsed is rejected when the job is saved, before it can ever fire.
- `TRG-R05` A failed poll is logged and retried on the next cycle without failing the job or scheduling a build.
- `TRG-R06` The last polled SCM revision is persisted per job so restarts do not cause duplicate builds for the same revision.
- `TRG-R07` Triggers on a disabled job do not schedule builds while the job remains disabled.
- `TRG-R08` Multiple triggers on one job each fire independently, and builds they schedule carry their own cause.

**Stories:**
- `TRG-UC01` [P1] Nightly build runs on a cron schedule (TRG-R01, TRG-R02, TRG-R07)
  - Given a job with a timer trigger spec, when the cron time arrives, then a build is scheduled with a timer cause
  - Given the job is disabled, when the cron time arrives, then no build is scheduled
- `TRG-UC02` [P1] Polling trigger rebuilds only on new commits (TRG-R03, TRG-R06, JOB-R09)
  - Given an SCM-backed job with polling, when a new commit appears upstream, then the next poll schedules a build
  - Given no new commit, when the next poll runs, then nothing is scheduled

## security (SEC) - Pluggable authentication realms and authorization strategies evaluating a hierarchical permission model for every access check.
- **User**: id, login, full_name, api_tokens
- **Permission**: id, scope, implied_by
- **AuthorizationStrategy**: type, grants
- `SEC-R01` Authentication is delegated to a pluggable security realm such as the built-in user database, with LDAP and SSO realms provided by plugins.
- `SEC-R02` Authorization is delegated to a pluggable strategy evaluated against a permission model where every protected action maps to a named permission.
- `SEC-R03` Permissions are scoped hierarchically - a grant at a parent scope applies to descendants unless a strategy overrides it.
- `SEC-R04` Every access check distinguishes the anonymous principal from authenticated users and denies by default what the strategy does not grant.
- `SEC-R05` The built-in security realm can allow self-service signup, optionally gated by CAPTCHA, and signup can be disabled entirely.
- `SEC-R06` A user can own multiple API tokens used to authenticate non-interactive CLI and API calls without a browser session.
- `SEC-R07` State-changing web requests require a CSRF crumb token issued to the authenticated session.
- `SEC-R08` Passwords are stored only as salted password hashes and are never persisted or logged in plaintext.
- `SEC-R09` Security configuration changes require administrative permission and take effect without exposing credential material in responses.
- `SEC-R10` Impersonation and run-as contexts, when enabled, still evaluate permissions as the effective user rather than bypassing checks.

**Stories:**
- `SEC-UC01` [P1] User logs in and accesses only what their permissions allow (SEC-R01, SEC-R02, SEC-R04)
  - Given valid credentials, when the user logs in, then a session is established and access is evaluated per permission
  - Given a user without job-admin permission, when they try to reconfigure a job, then access is denied
- `SEC-UC02` [P1] Script authenticates with an API token (SEC-R06, SEC-R07)
  - Given a user with a valid API token, when a CLI calls the API with it, then requests are authenticated as that user
  - Given a revoked token, when the API is called with it, then authentication fails
- `SEC-UC03` [P2] New user self-registers when signup is enabled (SEC-R05, SEC-R08)
  - Given signup enabled, when a visitor registers, then an account is created with a hashed password
  - Given signup disabled, when a visitor tries to register, then registration is rejected

## Non-functional
- `NF01` Build results are one of SUCCESS, UNSTABLE, FAILURE, NOT_BUILT or ABORTED, and combining results always yields the worse one.
- `NF02` A node offline or disabled state is detected and reflected in scheduling so no build is assigned to it.
- `NF03` Queue state and build records are persisted so restarts do not lose scheduled work or history.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream jenkinsci/jenkins core at commit 89aca868df1fb91728706f530eec9399f981436e on branch master.
- `A02` Coverage targets the core controller (jobs, queue, triggers, security); plugin-provided job types and extensions are documented only at contract level.
- `A03` Freestyle projects are the reference job type; Pipeline (workflow-cps) jobs are plugin-provided and only their scheduling contract is noted.

## Constraints
- **team**: jenkinsci/jenkins upstream community (CloudBees stewardship, plugin ecosystem maintainers)
- **deadline**: na: continuously developed upstream project on the master branch
- **budget_monthly**: na: open-source project without a hosting or infrastructure budget
- **infra_allowed**: ['java_jvm_runtime', 'embedded_servlet_container', 'persistent_jenkins_home', 'controller_and_agent_nodes', 'tcp_jnlp_or_ssh_agents', 'scm_polling']
- **infra_forbidden**: ['serverless_function_runtime', 'managed_saas_control_plane', 'ephemeral_stateless_controller']

## Technical plan
- **language**: Java controller core; Jelly views for the web UI; Java remoting on agents
- **runtime**: Embedded Winstone/Jetty servlet container serving the Jenkins WAR
- **persistence**: File-based JENKINS_HOME (job configs, build records, queue state); optional external DB only via plugins
- **queue**: Single controller-wide queue matching submitted tasks to node executors by labels and resource requirements
- **agents**: Remoting protocol over TCP, JNLP or SSH-launched executors
- **triggers**: In-controller cron timer spec and SCM polling; push webhooks are plugin-provided
- **security**: Pluggable security realms for authentication and permission-scoped authorization strategies
- **extensibility**: Jenkins plugin system provides job types, SCM providers, credentials and notifiers
- `D01` Plugin-delegated architecture: the core ships only job, queue, trigger and security contracts while job types, SCM providers and notifiers are plugins.
  - because: The core stays stable while the ecosystem grows through plugins; constraints.infra_forbidden lists no plugin host, so plugins run inside the same JVM.
  - rejected: Monolithic built-in implementations of every job type and SCM provider.
  - accepted_loss: Core behavior depends on which plugins are installed; contract-level guarantees only.
  - revisit_when: A plugin-less minimal distribution becomes a supported product.
- `D02` File-based JENKINS_HOME persistence instead of a required relational database.
  - because: Simple operations, survives controller restarts (NF03) and works on any filesystem without extra services.
  - rejected: A mandatory RDBMS for all Jenkins state.
  - accepted_loss: No transactional queries across jobs and builds; history bounded by retention policy (JOB-R06).
  - revisit_when: Fleet scale demands a shared or queryable datastore.
- `D03` Poll-based triggers evaluated inside the controller rather than trusting inbound SCM push webhooks.
  - because: Polling works behind NAT and needs no inbound endpoint; the last polled revision is persisted per job (TRG-R06).
  - rejected: Core handling of push webhook events from SCM servers.
  - accepted_loss: Build latency is bounded by the poll interval; push is only available via plugins.
  - revisit_when: Webhook ingestion becomes a core feature.

## Data model
- **Job**: name, disabled, concurrent_build, buildable, quiet_period
  - builds -> Build (one-to-many)
  - task -> QueueItem (one-to-many)
  - job -> Trigger (one-to-many)
  - scm_state -> SCMState (one-to-one)
- **Build**: number, result, cause, parameters, timestamp, duration
  - job -> Job (many-to-one)
  - executor -> Executor (many-to-one)
- **QueueItem**: task, why_blocked, quiet_period_remaining
  - task -> Job (many-to-one)
  - node -> Node (many-to-one)
  - executor -> Executor (one-to-one)
- **Node**: name, mode, num_executors, labels, offline
  - executors -> Executor (one-to-many)
- **Executor**: idle, current_executable, node
  - node -> Node (many-to-one)
- **User**: id, login, full_name, api_tokens
- **Permission**: id, scope, implied_by
  - implied_by -> Permission (many-to-one)
- **AuthorizationStrategy**: type, grants
- **Trigger**: spec, job, enabled
  - job -> Job (many-to-one)
- **SCMState**: revision, branch, last_poll
  - job -> Job (many-to-one)

## Contracts
- Contract `scm_poll` [http] triggers -> Git and SVN source control servers (SCM polling targets) (TRG-R03, TRG-R05, TRG-R06, JOB-R09)
  - idempotency: The last polled revision is persisted per job so restarts do not reschedule the same revision (TRG-R06, JOB-R09).
- Contract `timer_schedule` [job] triggers -> jobs (TRG-R01, TRG-R02, TRG-R04, TRG-R07, TRG-R08)
  - idempotency: The cron-like spec fires deterministically and each scheduled build records its own cause (TRG-R02, JOB-R08).
  - on_failure: Unparseable specs are rejected when the job is saved; disabled jobs never schedule (TRG-R04, TRG-R07).
- Contract `queue_assignment` [queue] jobs -> queue (QUE-R01, QUE-R02, QUE-R04, QUE-R05, QUE-R06, QUE-R07, QUE-R08, QUE-R10)
  - idempotency: Queue items are matched to free compatible executors; a cancelled item is removed without producing a build (QUE-R06).
  - on_failure: Blocked items keep a why_blocked reason and are reassigned when executors or labels free up (QUE-R01, QUE-R08).
- Contract `build_lifecycle` [job] jobs -> queue (JOB-R01, JOB-R02, JOB-R03, JOB-R04, JOB-R05, JOB-R06, JOB-R08, JOB-R10, JOB-R12)
  - idempotency: Each build gets a sequential number in its own directory; reruns create new builds (JOB-R02).
  - on_failure: Abort records ABORTED and keeps the build browsable; deleting a job is the only hard delete (JOB-R04, JOB-R11).
- Contract `web_authentication` [http] security -> jobs -> queue -> triggers (SEC-R01, SEC-R02, SEC-R04, SEC-R05, SEC-R06, SEC-R07, SEC-R08)
  - idempotency: API tokens and sessions authenticate idempotently; anonymous and authenticated principals are evaluated distinctly (SEC-R04, SEC-R06).
  - on_failure: na: synchronous request authentication; failures deny access rather than retrying.

---
Gate status: OK
