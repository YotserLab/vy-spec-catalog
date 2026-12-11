# Spec (generated; do not edit)

**Continuous integration server that turns source-control webhooks and schedules into containerized pipeline builds executed by runners.**  (size M)

**Users:** developer: User with read or write permission on a repository who triggers, watches and cancels builds; repo_admin: User with admin permission on a repository who manages its settings, secrets, hooks and cron jobs; instance_admin: Server administrator who manages users, global secrets and system configuration; guest: Unauthenticated visitor who can read public repositories and their build status; scm: Source control provider (GitHub, GitLab, Gitea, Bitbucket, etc.) that sends signed webhooks and receives commit statuses

**Scope:** repositories synced from SCM providers with per-repo permissions (read, write, admin) and visibility; webhook ingestion with signature verification and event parsing into build triggers; build lifecycle from pending through running to a terminal status, with cancel, retry, promote and rollback; pipeline YAML compiled into stages and steps forming a dependency DAG scheduled on matching runners; secrets at repository and organization scope with event restrictions and log masking; cron schedules, manual triggers and deploy promote/rollback events

**Out of scope:** the runner/agent execution engine internals (Docker backend, step runtime) beyond the scheduling contract; SCM provider API specifics and webhook signature algorithms beyond the verification contract; the web UI and CLI client behavior; enterprise-only features beyond the contract level noted in assumptions; template/starlark/jsonnet config conversion plugin internals

## repos (REP) - SCM-synced repositories with activation, visibility, per-user permissions, trust/protection flags and build throttling.
- **Repository**: namespace, name, slug, scm, visibility, active, trusted, protected, ignore_pulls, ignore_forks, throttle, timeout, counter, config
- **Perm**: user_id, repo_uid, read, write, admin
- States Repository: inactive -> active -> archived
- `REP-R01` A repository is activated in Drone only after an explicit activation step; webhooks for inactive repositories are acknowledged and ignored.
- `REP-R02` Repositories carry a visibility of public, private or internal that controls who can read them.
- `REP-R03` Each user holds a per-repository permission with read, write and admin flags synced from the SCM provider.
- `REP-R04` Write permission allows triggering and cancelling builds; admin permission is required for repository settings, secrets and hooks.
- `REP-R05` A repository can ignore all pull request events or ignore pull requests coming from forks.
- `REP-R06` A trusted repository may run privileged steps; an untrusted repository cannot.
- `REP-R07` A protected repository requires the pipeline configuration to be cryptographically signed before its builds run unblocked.
- `REP-R08` A repository can cap concurrent running builds via a throttle setting that leaves extra stages queued.
- `REP-R09` A repository can auto-cancel in-progress builds of the same ref when a newer push or pull request event arrives.
- `REP-R10` Each repository owns a webhook hook registered on the SCM provider pointing at the server hook endpoint.
- `REP-R11` A repository can be archived, which stops new builds while preserving history.
- `REP-R12` The repository owner account must be active for webhook-triggered builds to proceed.

**Stories:**
- `REP-UC01` [P1] Developer activates a repository and its webhooks start producing builds (REP-R01, REP-R10, REP-R12)
  - Given an SCM repository not yet activated, when the owner activates it, then a webhook hook is registered on the SCM
  - Given the repository is active and the owner is active, when a push webhook arrives, then a build is triggered
- `REP-UC02` [P1] Repo admin restricts fork pull requests (REP-R05, REP-R04)
  - Given a repo with ignore_forks enabled, when a pull request webhook arrives from a fork, then no build is created
  - Given the same repo with the flag disabled, when the pull request webhook arrives, then a build is created
- `REP-UC03` [P2] Guest browses public repository builds (REP-R02, REP-R03)
  - Given a public repository, when a guest lists builds, then build status is visible without authentication
  - Given a private repository, when a guest tries to list builds, then access is denied

## builds (BLD) - Build records created from hooks and schedules with a linear status lifecycle, sequential numbering, cancel/retry/promote/rollback and SCM commit statuses.
- **Build**: number, status, event, action, ref, trigger, parent, deploy, message, author, params
- States Build: pending -> running -> success | failure | killed | error | skipped | declined
- `BLD-R01` Every accepted trigger creates a build in pending status carrying the event, action, ref, author, message and parameters of the hook.
- `BLD-R02` A build number is allocated from the repository's atomic counter at creation time and is unique per repository.
- `BLD-R03` A build is done when its status is success, failure, killed, error, skipped or declined; waiting_on_dependencies, pending, running and blocked are unfinished.
- `BLD-R04` Cancelling a build marks it and its running stages and steps as killed and notifies the SCM of the terminal status.
- `BLD-R05` A failed or cancelled build can be retried, which creates a new build linked to the original.
- `BLD-R06` A build can be promoted to a deployment target, recording the target and creating a promote event build.
- `BLD-R07` A rollback creates a new build that re-runs the configuration of a previous successful build.
- `BLD-R08` Every build state change is pushed to the SCM as a commit status so the change request shows pipeline state.
- `BLD-R09` A build created from an unverified or validator-blocked pipeline has its stages blocked until a repo admin approves them.
- `BLD-R10` Build list endpoints expose build metadata but never secret values or pipeline configuration contents.

**Stories:**
- `BLD-UC01` [P1] Push webhook produces a numbered build that reports status to SCM (BLD-R01, BLD-R02, BLD-R08)
  - Given an active repository, when a signed push webhook arrives, then a pending build with the next number is created
  - Given the build reaches a terminal status, when statuses sync, then the SCM commit status reflects it
- `BLD-UC02` [P1] Developer cancels a running build (BLD-R04, BLD-R08)
  - Given a running build, when a developer with write permission cancels it, then the build and its active steps end killed
  - Given the cancelled build, when SCM statuses sync, then the commit status shows the killed state
- `BLD-UC03` [P2] Repo admin promotes a verified build to production (BLD-R06, REP-R07)
  - Given a successful build on a protected repo, when the admin promotes it to production, then a promote build targets that deployment
  - Given a blocked build awaiting approval, when the admin approves it, then its stages leave blocked state
- `BLD-UC04` [P3] Operator rolls back to a previous build (BLD-R07, BLD-R05)
  - Given a list of past builds, when a rollback is requested for an older one, then a new build reruns that build's configuration

## stages (STG) - Pipeline stages and steps compiled from YAML into a dependency DAG and scheduled on runners matching platform and labels.
- **Stage**: name, number, kind, type, status, os, arch, depends_on, labels, limit, on_success, on_failure
- **Step**: number, name, image, status, exit_code, detached
- States Stage: waiting_on_dependencies -> pending -> running -> success | failure | killed | error | skipped
- States Step: pending -> running -> success | failure | killed | error | skipped
- `STG-R01` Each matched pipeline in the YAML becomes one stage; unnamed pipelines become a stage named default.
- `STG-R02` Stages declare depends_on names forming a DAG; a dependency cycle rejects the whole build at trigger time.
- `STG-R03` A stage starts pending only when it has no dependencies or all dependencies succeeded; otherwise it waits_on_dependencies.
- `STG-R04` Stages whose trigger status filter does not match the build outcome are marked skipped instead of executed.
- `STG-R05` A stage can request specific OS, architecture and labels so only compatible runners pick it up.
- `STG-R06` A stage with errignore continues the build even when its steps fail.
- `STG-R07` Per-stage concurrency limits and per-repository throttle cap how many stages run simultaneously.
- `STG-R08` Steps inside a stage run sequentially unless marked detached, which allows parallel execution.
- `STG-R09` The runner records each step's exit code and maps it to the step status success or failure.
- `STG-R10` Step logs stream to the server during execution so users can tail a running build.
- `STG-R11` A stage left incomplete by a server restart is resumed or failed rather than silently lost.

**Stories:**
- `STG-UC01` [P1] Multi-stage pipeline runs in dependency order (STG-R01, STG-R02, STG-R03)
  - Given a YAML with build then test stages where test depends_on build, when the build runs, then test waits until build succeeds
  - Given a YAML with a dependency cycle, when the webhook triggers, then the build is created with an error status
- `STG-UC02` [P1] Stage failure skips downstream stages by default (STG-R03, STG-R04)
  - Given a deploy stage depending on a failing test stage, when test fails, then deploy never runs and the build ends failure
  - Given a stage filtered to only run on success, when the upstream fails, then the stage is marked skipped
- `STG-UC03` [P2] Runner picks only stages matching its platform (STG-R05, STG-R07)
  - Given a stage requiring linux/arm64, when only an amd64 runner is connected, then the stage stays queued
  - Given an arm64 runner connects, when capacity frees, then the stage is assigned to it

## secrets (SEC) - Secrets stored at repository and organization scope with name validation, event restrictions and log masking, resolved at build time.
- **Secret**: repo_id, namespace, name, data, pull_request, pull_request_push
- States Secret: stored -> injected | unused
- `SEC-R01` A secret name must be non-empty and contain only letters, digits, dash, underscore and dot; other characters are rejected.
- `SEC-R02` A secret must have a non-empty value; empty values are rejected at creation and update.
- `SEC-R03` Secret values are write-only through the API - responses expose name and metadata but never the stored value.
- `SEC-R04` Repository secrets belong to one repository; organization secrets belong to a namespace shared by its member repositories.
- `SEC-R05` Managing organization secrets requires admin membership of that organization in the SCM provider.
- `SEC-R06` Secrets are withheld from pull request builds unless explicitly flagged for pull requests, so fork code never sees unflagged secrets.
- `SEC-R07` Secrets can be declared encrypted inside the pipeline YAML and are decrypted only at runtime on the runner.
- `SEC-R08` Secret values are resolved per build and injected into steps as masked environment values so they never appear in logs.
- `SEC-R09` An external secret service endpoint can supply secrets server-side, merged with stored and static secrets.
- `SEC-R10` Deleting a secret removes it from future builds but does not rewrite logs of builds that already ran.

**Stories:**
- `SEC-UC01` [P1] Repo admin stores a deploy token usable only by the deploy step (SEC-R01, SEC-R02, SEC-R03)
  - Given a valid secret name and value, when the admin creates it, then it is stored for the repository
  - Given the stored secret, when the admin lists secrets, then the value is never returned
- `SEC-UC02` [P1] PR build receives restricted secrets (SEC-R04, SEC-R06, SEC-R08)
  - Given an unflagged secret, when a pull request build runs, then the secret is not injected
  - Given a secret flagged pull_request, when a pull request build runs, then the value is injected and masked in logs
- `SEC-UC03` [P2] Org admin shares a registry credential across repos (SEC-R04, SEC-R05)
  - Given admin membership of the org, when the admin creates a namespace secret, then member repos resolve it
  - Given a user without org admin, when they try to manage namespace secrets, then access is denied

## triggers (TRG) - Webhook, cron, manual and deploy triggers that decide whether a hook produces a build and which pipelines match.
- **Hook**: event, action, ref, target, message, author, deployment
- **Cron**: name, expr, event, branch, target, disabled, next
- States Cron: scheduled -> firing -> scheduled
- `TRG-R01` Incoming webhooks are parsed per SCM provider and verified against the repository's signing secret before any build is created.
- `TRG-R02` A commit message or title containing a skip directive such as [ci skip], [skip ci] or ***no_ci*** causes the hook to be ignored entirely.
- `TRG-R03` Each pipeline in the YAML declares trigger filters for branch, ref, event, action, repo, target, cron name and instance; non-matching pipelines are skipped.
- `TRG-R04` If no pipeline matches the hook's filters, no build is created.
- `TRG-R05` Cron jobs are per-repository schedules with a cron expression, event, branch and optional deploy target that fire automatically.
- `TRG-R06` A disabled cron job does not fire; its next-run timestamp is recomputed while enabled.
- `TRG-R07` A manual build can be triggered via the API for a chosen commit or branch by a user with write permission.
- `TRG-R08` Promote and rollback events create builds flagged with the deployment target so only pipelines filtered for that target run.
- `TRG-R09` Branch deletion and closed pull request webhooks clean up build indexes without creating builds.
- `TRG-R10` Build titles and messages are truncated to a bounded length before storage.

**Stories:**
- `TRG-UC01` [P1] Push webhook triggers only pipelines matching the branch filter (TRG-R01, TRG-R03, TRG-R04)
  - Given a YAML with one pipeline filtered to main and one to develop, when a push to main arrives, then only the main pipeline becomes a stage
  - Given a push whose filters match nothing, when the webhook is processed, then no build is created
- `TRG-UC02` [P1] Commit with skip directive does not build (TRG-R02)
  - Given a push webhook whose message contains [ci skip], when processed, then no build is created
  - Given a tag webhook, when processed, then skip directives in messages are ignored and the build proceeds
- `TRG-UC03` [P2] Repo admin schedules a nightly cron build (TRG-R05, TRG-R06)
  - Given a valid cron expression, when the admin creates the cron job, then it fires at the scheduled times
  - Given the cron job is disabled, when its time arrives, then no build is created
- `TRG-UC04` [P2] Operator promotes a build to a deploy target (TRG-R08, BLD-R06)
  - Given a successful build, when the admin promotes it to production, then a promote build runs only pipelines targeting production

## users (USR) - Users authenticated through SCM OAuth with synced profiles, stored SCM tokens, sessions and admin/machine flags.
- **User**: login, email, admin, machine, active, token, refresh, expiry
- **Session**: user_id, created
- `USR-R01` Users authenticate exclusively through an SCM provider OAuth flow; no local password accounts exist.
- `USR-R02` A user record is created or refreshed from the SCM profile on login, carrying login, name, email and avatar.
- `USR-R03` The user's SCM OAuth token and refresh token are stored server-side and renewed automatically before expiry.
- `USR-R04` A user flagged admin holds instance-wide rights including listing and managing secrets across namespaces.
- `USR-R05` API requests resolve a cookie session to a user; requests without a valid session proceed as guest.
- `USR-R06` A deactivated user cannot authenticate new sessions and their owned repositories stop producing builds.
- `USR-R07` Machine users represent non-human actors such as runners and are flagged distinctly in request logs.
- `USR-R08` A background sync periodically refreshes repository membership and permission data from the SCM provider.

**Stories:**
- `USR-UC01` [P1] Developer logs in via GitHub OAuth and sees their repositories (USR-R01, USR-R02, USR-R05)
  - Given a valid SCM account, when the user completes OAuth, then a session cookie is issued and a user record exists
  - Given the session cookie, when the user calls the API, then requests are evaluated as that user
- `USR-UC02` [P2] Instance admin manages users and global secrets (USR-R04, SEC-R05)
  - Given an admin user, when they list all secrets, then secrets across namespaces are returned without values
  - Given a non-admin user, when they try the same call, then access is denied

## Non-functional
- `NF01` A build, stage or step is done exactly when its status is not waiting_on_dependencies, pending, running or blocked; failure states are failure, killed and error.
- `NF02` Secret values are never returned by API list endpoints and are masked in step logs before persistence.
- `NF03` Build numbers are allocated by an atomic per-repository counter so concurrent triggers never reuse a number.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes the drone branch of harness/drone at commit c154fdfd6d33f33f4404e84f0962b8f2dc231b62; the main branch is now the Gitness monorepo and was not used.
- `A02` Repository and global secret storage is implemented only in non-OSS builds; in OSS builds secrets come from encrypted YAML values and runner-provided static secrets.
- `A03` Coverage targets the Drone Community Edition server; enterprise license enforcement and premium plugins are out of scope.

## Constraints
- **team**: na: upstream open-source project (harness/drone drone branch) maintained by a small core team; no fixed delivery team
- **deadline**: na: no fixed delivery deadline; continuous upstream development
- **budget_monthly**: na: no budget; self-hosted single Go binary plus optional runner hosts
- **infra_allowed**: ['sqlite3', 'mysql or mariadb', 'postgresql', 'redis for distributed locking', 's3-compatible blob store for logs', 'docker on runner hosts']
- **infra_forbidden**: []

## Technical plan
- **backend**: Go single binary server (chi router) with store interfaces under store/ per aggregate
- **database**: SQLite by default (DRONE_DATABASE_DRIVER=sqlite3); MySQL and PostgreSQL drivers supported
- **rpc**: drone-runtime RPC between server and runner agents; runners poll for scheduled work
- **coordination**: Redis via redsync for distributed locking when running multiple server replicas
- **logs**: step logs streamed live to the server and persisted to a blob store (livelog)
- `D01` The server is SCM-agnostic: provider-specific code lives behind go-scm drivers and per-provider webhook parsers
  - because: one deployment must support GitHub, GitLab, Gitea, Bitbucket and others without forking (REP-R10, TRG-R01)
  - rejected: one server build per SCM provider
  - accepted_loss: provider quirks leak into webhook parsing and status mapping
  - revisit_when: a provider API change breaks the driver abstraction
- `D02` Build execution is delegated to external runner agents over RPC; the server only schedules stages and steps
  - because: pipeline steps run untrusted containerized code and must never execute inside the server process
  - rejected: executing steps in-process inside the Drone server
  - accepted_loss: server and runner availability are coupled; interrupted stages need resume handling (STG-R11)
  - revisit_when: runner protocol needs capabilities beyond stage/step scheduling
- `D03` Secrets are resolved server-side and injected into steps as masked environment values; YAML-declared secrets are decrypted only on the runner
  - because: runners and step logs are untrusted surfaces; secret values must never appear in API responses or logs (SEC-R03, SEC-R08, NF02)
  - rejected: client-side decryption of secrets inside the pipeline
  - accepted_loss: secret resolution adds a server round-trip per step
  - revisit_when: an external secret manager becomes the mandated source (SEC-R09)

## Data model
- **Build**: number, status, event, action, ref, trigger, parent, deploy, message, author, params
  - parent -> Build (many-to-one)
  - ref -> Repository (many-to-one)
- **Repository**: namespace, name, slug, scm, visibility, active, trusted, protected, ignore_pulls, ignore_forks, throttle, timeout, counter, config
  - repo_uid -> Perm (one-to-many)
  - id -> Secret (one-to-many)
  - id -> Hook (one-to-many)
  - id -> Cron (one-to-many)
  - ref -> Build (one-to-many)
- **Perm**: user_id, repo_uid, read, write, admin
  - user_id -> User (many-to-one)
  - repo_uid -> Repository (many-to-one)
- **Secret**: repo_id, namespace, name, data, pull_request, pull_request_push
  - repo_id -> Repository (many-to-one)
- **Stage**: name, number, kind, type, status, os, arch, depends_on, labels, limit, on_success, on_failure
  - depends_on -> Stage (many-to-many)
  - number -> Step (one-to-many)
- **Step**: number, name, image, status, exit_code, detached
- **Hook**: event, action, ref, target, message, author, deployment
  - id -> Build (one-to-many)
- **Cron**: name, expr, event, branch, target, disabled, next
  - id -> Repository (many-to-one)
- **User**: login, email, admin, machine, active, token, refresh, expiry
  - user_id -> Session (one-to-many)
- **Session**: user_id, created
  - user_id -> User (many-to-one)

## Contracts
- Contract `scm_webhook_ingest` [http] scm_provider -> triggers -> repos (TRG-R01, TRG-R02, TRG-R03, TRG-R04, REP-R10)
  - idempotency: each hook maps to at most one pending build per repository; signature verification gates every call (TRG-R01)
- Contract `stage_scheduling` [queue] stages -> runner_agent (STG-R03, STG-R05, STG-R07, BLD-R03)
  - idempotency: stages are claimed atomically; a runner that dies leaves the stage resumable or failed (STG-R11)
  - on_failure: unclaimed or failed stages stay queued until a compatible runner picks them up or the build is cancelled
- Contract `commit_status_callback` [http] builds -> scm_provider (BLD-R04, BLD-R08)
  - idempotency: status posts are keyed by commit SHA; repeated posts converge to the latest build state
- Contract `log_streaming` [event] stages -> log_blob_store -> developer (STG-R10, BLD-R10)
  - idempotency: log chunks carry sequence offsets; consumers can resume from the last persisted chunk
  - on_failure: a failed log write is retried by the agent; steps continue even if log persistence lags

---
Gate status: OK
