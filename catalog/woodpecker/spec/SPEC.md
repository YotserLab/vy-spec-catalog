# Spec (generated; do not edit)

**Self-hosted continuous integration server that turns forge webhook events into pipelines of containerized steps executed by agents.**  (size L)

**Users:** developer: User who triggers, watches and manages pipeline runs for repositories they have pull or push permission on; repo_admin: User with admin permission on a repository who manages its secrets, settings and approval policy; instance_admin: Server administrator who manages global secrets, agents, users and system configuration; forge: External forge (GitHub, GitLab, Gitea, Forgejo, Bitbucket) that sends webhook events and receives commit statuses

**Scope:** repository sync from forges, repository permissions (pull, push, admin) and visibility; pipeline creation from webhook events (push, pull request, tag, release, cron, manual) and skip-ci commit messages; pipeline and workflow approval gating (blocked/declined) before execution; step workflow compilation with depends_on DAG, when filters, platform/labels and event restrictions; secrets scoped to repo, org or global with image and event filters, precedence and log masking

**Out of scope:** the agent-side step execution engine (docker backend, pipeline runtime) beyond the server contract; forge-specific webhook signature verification and SCM API details; the web UI and Vue frontend behavior; queue driver internals (Redis, SQL) beyond task distribution to agents; plugin/extension protocol for secrets beyond the extension point; cron schedule definition UI; only the EventCron trigger contract is in scope

## repos (REP) - Repository registration from SCM forges, per-user permissions (pull, push, admin), visibility and organization membership that gate pipeline access.
- **Repo**: id, forge_id, full_name, owner, name, visibility, visibility_sync, active, require_approval, approval_allowed_users, default_branch, allow_prune
- **Perm**: user_id, repo_id, pull, push, admin, synced
- **Org**: id, name, visibility
- States Repo: inactive -> active | removed
- States Perm: granted -> revoked | synced
- `REP-R01` A repository is only usable for CI when it is registered in Woodpecker and its active flag is true.
- `REP-R02` A Perm row grants each of pull, push and admin independently; pull is required to read pipelines and push is required to trigger and manage them.
- `REP-R03` Repository permissions are synced from the forge and stored with a synced timestamp so drift can be detected and re-synced.
- `REP-R04` When visibility_sync is enabled the repo visibility is overwritten from the forge on every sync; otherwise the local value is kept.
- `REP-R05` A public repository grants implicit read access to any authenticated user; a private repository only to users holding a Perm row.
- `REP-R06` An admin Perm holder can manage repository secrets, pipeline settings and the approval policy; a push holder can trigger and restart pipelines but not change settings.
- `REP-R07` require_approval is a repository-level enum with exactly four modes - none, forks, pull_requests and all_events - defaulting to forks.
- `REP-R08` In forks approval mode only pull request pipelines whose source branch comes from a fork are blocked pending approval; other events run immediately.
- `REP-R09` Users listed in approval_allowed_users bypass approval for every event, including fork pull requests.
- `REP-R10` Pipelines created by Woodpecker itself (cron and manual events) are never blocked for approval regardless of the approval mode.
- `REP-R11` An Org groups repositories and users; OrgPerm carries member and admin flags that control org-level secret and repo management.
- `REP-R12` Removing a repository from the forge or disabling it in Woodpecker stops new pipelines but preserves existing pipeline history.

**Stories:**
- `REP-UC01` [P1] Developer syncs a repository from the forge and gets read access through a synced Perm row (REP-R01, REP-R02, REP-R03)
  - Given an active registered repo with a pull Perm for the user, when the user lists pipelines, then they are returned
  - Given a repo synced 30 days ago, when a permission resync runs, then the synced timestamp is refreshed
- `REP-UC02` [P1] Repo admin protects the repository from untrusted fork pull requests (REP-R07, REP-R08, REP-R09, REP-R10)
  - Given require_approval forks and a fork PR pipeline, when it is created, then it enters blocked status
  - Given the same repo and a push to the default branch, when the event arrives, then the pipeline is created without approval
- `REP-UC03` [P2] Instance admin manages organization-scoped secrets across member repos (REP-R06, REP-R11)
  - Given an org admin and a member repository, when they list org secrets, then org-scoped secrets are visible for injection
  - Given a non-admin org member, when they try to create an org secret, then the request is rejected

## pipelines (PIP) - Pipeline lifecycle from forge webhook events through approval gating, queueing, step execution and terminal status aggregation.
- **Pipeline**: id, number, repo_id, forge_id, event, status, message, commit, branch, ref, author, from_fork, pull_request_id
- **Workflow**: id, pipeline_id, name, state, platform
- **Step**: id, workflow_id, name, state, exit_code, started, finished
- States Pipeline: created -> pending -> running -> success | failure | error | killed | canceled | blocked | declined | skipped
- States Workflow: pending -> running -> success | failure | error | killed | canceled | skipped
- States Step: pending -> running -> success | failure | error | killed | skipped
- `PIP-R01` A pipeline is created per qualifying webhook event for an active repository; the event must be one of push, pull_request, pull_request_closed, pull_request_metadata, tag, release, deploy, cron or manual.
- `PIP-R02` A commit message containing a skip directive such as [skip ci] or [ci skip] causes pipeline creation to be aborted and no pipeline is recorded for that push.
- `PIP-R03` A pipeline that needs approval is persisted with status blocked and produces no queue tasks until a user approves or declines it.
- `PIP-R04` Approving a blocked pipeline transitions it to pending so the scheduler can enqueue it; declining it transitions it to declined, a terminal state.
- `PIP-R05` Only a user with admin permission on the repository can approve or decline a blocked pipeline.
- `PIP-R06` Restarting a finished or failed pipeline creates a new pipeline number for the same commit while canceling stops running and pending steps.
- `PIP-R07` Cron and manual pipelines skip approval gating entirely and go straight to pending.
- `PIP-R08` A pipeline aggregates its child workflows and steps; the pipeline status is derived from their terminal states rather than stored independently.
- `PIP-R09` A step that exits with a non-zero code yields failure; a step that cannot start or whose config is invalid yields error.
- `PIP-R10` Pending and running pipelines occupy queue capacity; blocked, declined, canceled and terminal pipelines do not.
- `PIP-R11` Pull request pipelines record whether the source branch is a fork (from_fork) because fork pipelines are subject to approval gating and reduced secret exposure.
- `PIP-R12` Cancelling a pipeline marks running steps killed and pending steps canceled so no further work is scheduled for it.
- `PIP-R13` Each pipeline run belongs to exactly one forge and repository pair and is keyed by a monotonically increasing per-repo number.
- `PIP-R14` A failed or errored step marks its workflow failure but independent workflows may still run unless the pipeline is canceled.

**Stories:**
- `PIP-UC01` [P1] A push to the default branch triggers a pipeline that runs to completion (PIP-R01, PIP-R02, PIP-R08)
  - Given an active repo subscribed to push events, when a push webhook arrives, then a pipeline numbered N+1 is created in pending state
  - Given a push with commit message containing skip ci, when the event is processed, then no pipeline row is created
- `PIP-UC02` [P1] A fork pull request is held for approval before any secret-bearing step runs (PIP-R03, PIP-R04, PIP-R05, PIP-R07, PIP-R11)
  - Given require_approval forks and a fork PR event, when the pipeline is created, then its status is blocked and no queue tasks exist
  - Given a repo admin approves the blocked pipeline, when approval is applied, then the status becomes pending and tasks are enqueued
- `PIP-UC03` [P2] Developer restarts a failed pipeline and inspects per-step status (PIP-R06, PIP-R08, PIP-R09, PIP-R14)
  - Given a pipeline whose step failed with exit code 1, when the developer restarts it, then a new pipeline number is created for the same commit
  - Given one failing step in a multi-workflow pipeline, when it finishes, then sibling workflows continue to their own terminal states

## steps (STP) - YAML workflow compilation into step DAGs with depends_on ordering, when/event/platform filters, image-based plugins and secret availability constraints.
- **WorkflowConfig**: name, when, depends_on, platform, labels, steps
- **StepConfig**: name, image, commands, depends_on, when, failure, detached, privileged, volumes, environment
- States StepConfig: declared -> compiled -> scheduled -> finished
- `STP-R01` Each workflow in the pipeline YAML compiles into an ordered set of steps; a step's depends_on list must reference names of sibling steps in the same workflow.
- `STP-R02` A step with a depends_on entry runs only after all its dependencies reach a terminal state; a dependency failure skips the dependent step unless it declares failure ignore or similar handling.
- `STP-R03` The when block filters which events, branches, refs, paths and statuses trigger a workflow or step; an empty when matches every event.
- `STP-R04` Pull request pipelines never receive fork secrets unless explicitly allowed; secrets with image filters only reach steps whose image matches the filter.
- `STP-R05` A secret referenced in a step must satisfy its event filter and, when image filters exist, the step must be a plugin step using a matching image - normal steps cannot consume filtered secrets.
- `STP-R06` The platform attribute restricts a workflow to agents advertising that platform label; workflows with no platform match any agent.
- `STP-R07` Steps run inside containers described by image; the server stores the image reference and the agent pulls and executes it.
- `STP-R08` A detached step runs independently and does not block dependent steps from being scheduled when it finishes with failure.
- `STP-R09` The compiler builds the step graph as a DAG and rejects configurations where depends_on forms a cycle or references unknown names.
- `STP-R10` Environment variables injected into a step include CI metadata (commit, branch, event) plus repo, org and global secrets resolved per pipeline.
- `STP-R11` Steps that are skipped because their when filter or a failed dependency does not apply receive status skipped rather than pending.
- `STP-R12` A step failure can be tolerated per its failure setting; tolerated failures do not fail the workflow while untolerated ones do.

**Stories:**
- `STP-UC01` [P1] Developer declares a build-then-test workflow ordered by depends_on (STP-R01, STP-R02, STP-R09)
  - Given steps test depending on build, when the pipeline compiles, then test is scheduled only after build succeeds
  - Given depends_on naming a nonexistent step, when the YAML compiles, then compilation fails with an unknown dependency error
- `STP-UC02` [P1] Secrets are injected only into steps allowed to see them (STP-R04, STP-R05, STP-R10)
  - Given a secret restricted to a plugin image, when a normal step references it, then compilation fails with a not-allowed error
  - Given the same secret and a step running the matching plugin image, when the pipeline runs, then the secret value is injected as an environment variable
- `STP-UC03` [P2] when filters restrict workflows to specific events and branches (STP-R03, STP-R11)
  - Given a workflow with when branch main, when a pull request pipeline is created, then the workflow is compiled as skipped or absent for that event
  - Given a step whose when event is tag only, when a push event runs, then the step status is skipped

## secrets (SEC) - Repository, organization and global secret storage with name validation, image/event scoping, precedence resolution and log masking.
- **Secret**: id, org_id, repo_id, name, value, images, events, note, created, updated
- States Secret: defined -> injected | unused
- `SEC-R01` A secret name must be a valid environment-style identifier; names containing invalid characters or reserved prefixes are rejected at create and update.
- `SEC-R02` Secret values are write-only through the API - list endpoints return metadata without the value and get-by-name endpoints never expose it.
- `SEC-R03` Secrets exist at three scopes - repository, organization and global - resolved for a pipeline in that precedence order with the first match winning on name collision.
- `SEC-R04` Repository secrets are only injected into pipelines of that repository; organization secrets into pipelines of member repositories; global secrets into every pipeline.
- `SEC-R05` A secret may declare image filters restricting it to steps running matching images, and event filters restricting it to matching pipeline events.
- `SEC-R06` An empty image list and empty event list mean the secret is available to all steps and all events respectively; pull request variants share the pull event filter.
- `SEC-R07` Secret values are collected as mask strings so every occurrence in step logs is redacted before logs are stored or streamed.
- `SEC-R08` Deleting a secret removes it from future pipeline compilations but does not rewrite already-recorded logs or running steps.
- `SEC-R09` A secret may also be supplied by an external HTTP extension that is merged with database secrets, letting operators back secrets by an external vault.
- `SEC-R10` Duplicate secret names within the same scope are prevented by a unique constraint; across scopes the higher-precedence value shadows the lower one.
- `SEC-R11` Netrc credentials are merged into secret resolution so private registry authentication travels with the pipeline environment.

**Stories:**
- `SEC-UC01` [P1] Repo admin stores a deploy token usable only by the deploy plugin image on release events (SEC-R01, SEC-R02, SEC-R05, SEC-R06)
  - Given a secret with image filter deploy-plugin and event filter release, when a push pipeline runs, then the secret is not injected
  - Given a release pipeline with a step using that image, when steps compile, then the secret value is injected and masked in logs
- `SEC-UC02` [P1] Instance admin defines a global registry credential inherited by all repos (SEC-R03, SEC-R04, SEC-R10)
  - Given a global secret named REGISTRY_TOKEN and no repo or org secret with that name, when any pipeline compiles, then the global value is injected
  - Given a repo secret with the same name, when that repo's pipeline compiles, then the repo value wins
- `SEC-UC03` [P2] Operator audits secret usage without exposing values (SEC-R02, SEC-R07, SEC-R08)
  - Given existing secrets, when a repo admin lists secrets, then names, images, events and notes are returned but never values
  - Given a deleted secret that appeared in an old log, when logs are viewed, then previously masked values remain masked

## Non-functional
- `NF01` Pipeline statuses are computed from step and workflow terminal states so a run ends in exactly one of success, failure, error, killed, canceled, blocked or declined.
- `NF02` Secret values are never returned by list or show API endpoints and are masked in step logs before they are persisted.
- `NF03` A blocked pipeline does not occupy agent queue slots; approval transitions it to pending for scheduling.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream woodpecker-ci/woodpecker at commit fed63b290755fa8d0da12803cb4c498a656deb60 on branch main.
- `A02` Coverage targets the server component (API, pipeline orchestration, secret resolution); the Go CLI and web frontend are documented only at contract level.
- `A03` Forge interactions are described as event contracts; each forge's webhook signature and API specifics are out of scope.

## Constraints
- **team**: na: upstream is maintained by the Woodpecker CI community; the catalog team maintains this spec
- **deadline**: na: ongoing catalog curation with no fixed deadline
- **budget_monthly**: na: self-hosted community edition; only hosting for the server, database and agent machines applies
- **infra_allowed**: ['one Go server process serving the REST API and web UI', 'SQLite, PostgreSQL or MySQL database for repos, pipelines, steps and secrets', 'optional Redis or SQL-backed queue distributing tasks to agents', 'agent hosts that pull and run pipeline step containers (Docker or Kubernetes backend)', 'outbound network from agents to container registries and from the server to forge APIs']
- **infra_forbidden**: ['mandatory Kubernetes control plane for the server itself', 'centralized SaaS control plane or telemetry backend', 'managed secret vault as a requirement (HTTP extension point only, SEC-R09)', 'built-in billing, subscriptions or license enforcement']

## Technical plan
- **language**: Go (server) with a Vue 3 web frontend
- **server**: single Go process exposing REST API, webhook receivers, scheduler and UI static assets
- **storage**: SQL datastore (SQLite default, PostgreSQL/MySQL supported) for repos, perms, pipelines, steps, secrets
- **queue**: pluggable task queue (SQL or Redis driver) distributing compiled steps to agents
- **execution**: agents run each step as a container image; the server stores configs, statuses and logs only
- **integration**: forge webhooks in, commit statuses and SCM API calls out
- `D01` Server/agent split with a pluggable queue instead of executing steps in-process
  - because: PIP-R10 keeps only pending/running pipelines in queue capacity and STP-R07 delegates container execution to agents, so the server scales by adding agents rather than running workloads itself
  - rejected: Monolithic server that also executes pipeline steps
  - accepted_loss: Queue driver internals and agent-side runtime are out of scope; task distribution is a contract, not a guarantee
  - revisit_when: Queue semantics need stronger ordering or exactly-once guarantees than the drivers provide
- `D02` Approval gating is a four-mode repository enum applied only to external events
  - because: REP-R07..R10 and PIP-R03..PIP-R07 gate forks, pull requests or all events while cron/manual pipelines bypass approval entirely, matching trust boundaries of external code
  - rejected: Per-pipeline approval flags or instance-wide approval policy
  - accepted_loss: Fork pipelines block queue capacity until a repo admin acts (mitigated by NF03: blocked runs hold no slots)
  - revisit_when: Organizations need finer approval granularity than the four repo-level modes
- `D03` Secrets resolve by strict precedence repository > organization > global with write-only storage and log masking
  - because: SEC-R02..SEC-R07 and STP-R04/STP-R05 make secrets unexposed via API, shadowed deterministically and redacted in persisted logs before storage
  - rejected: Single global secret namespace or plaintext-readable secrets
  - accepted_loss: Operators cannot audit secret usage history beyond mask metadata
  - revisit_when: An external vault extension (SEC-R09) becomes the default backend
- `D04` Pipeline YAML compiles server-side into a step DAG validated before scheduling
  - because: STP-R01/STP-R09 reject cyclic or unknown depends_on at compile time and STP-R03/R06 filter by event, platform and labels so agents receive only runnable steps
  - rejected: Agents parsing raw YAML independently per step
  - accepted_loss: Compilation is a server bottleneck for very large workflow files
  - revisit_when: Workflow count per pipeline makes server-side compilation measurably slow

## Data model
- **Pipeline**: id, number, repo_id, forge_id, event, status, message, commit, branch, ref, author, from_fork, pull_request_id
  - repo_id -> Repo (many-to-one)
  - pipeline_id -> Workflow (one-to-many)
- **Workflow**: id, pipeline_id, name, state, platform
  - pipeline_id -> Pipeline (many-to-one)
  - workflow_id -> Step (one-to-many)
- **Step**: id, workflow_id, name, state, exit_code, started, finished
  - workflow_id -> Workflow (many-to-one)
- **Repo**: id, forge_id, full_name, owner, name, visibility, visibility_sync, active, require_approval, approval_allowed_users, default_branch, allow_prune
  - repo_id -> Perm (one-to-many)
  - repo_id -> Pipeline (one-to-many)
  - repo_id -> Secret (one-to-many)
- **Perm**: user_id, repo_id, pull, push, admin, synced
  - repo_id -> Repo (many-to-one)
- **Org**: id, name, visibility
  - org_id -> Repo (one-to-many)
  - org_id -> Secret (one-to-many)
- **Secret**: id, org_id, repo_id, name, value, images, events, note, created, updated
  - repo_id -> Repo (many-to-one)
  - org_id -> Org (many-to-one)
- **WorkflowConfig**: name, when, depends_on, platform, labels, steps
  - steps -> StepConfig (one-to-many)
  - pipeline -> Pipeline (one-to-many)
- **StepConfig**: name, image, commands, depends_on, when, failure, detached, privileged, volumes, environment
  - workflow -> WorkflowConfig (many-to-one)
  - environment -> Secret (many-to-many)

## Contracts
- Contract `forge_webhook` [http] forges -> pipelines (PIP-R01, PIP-R02, PIP-R11, PIP-R13)
  - idempotency: one pipeline per qualifying webhook event; skip-ci directives abort creation before any pipeline row exists (PIP-R01, PIP-R02)
  - on_failure: webhook verification or parsing failures reject the event; no partial pipeline is persisted (PIP-R01)
- Contract `approval_gate` [http] developers -> pipelines (PIP-R03, PIP-R04, PIP-R05, PIP-R07, REP-R07, REP-R08, REP-R09, REP-R10)
  - idempotency: approve transitions blocked -> pending once; decline is terminal; only repo admins may act (PIP-R04, PIP-R05)
- Contract `agent_task_queue` [queue] pipelines -> ci_agents (PIP-R08, PIP-R10, PIP-R12, PIP-R14, STP-R11)
  - idempotency: blocked/declined/canceled pipelines occupy no queue slots; only pending/running work is scheduled (PIP-R03, PIP-R10, NF03)
  - on_failure: agent loss requeues pending steps through the queue driver; killed steps end the run via PIP-R12
- Contract `secret_injection` [job] secrets -> steps (SEC-R01, SEC-R02, SEC-R03, SEC-R05, SEC-R06, SEC-R07, STP-R04, STP-R05, STP-R10)
  - idempotency: resolution order repo > org > global is deterministic per pipeline; values are masked in logs before persistence (SEC-R03, SEC-R07, NF02)
  - on_failure: filtered secrets are rejected for normal steps; only plugin images may consume them (STP-R04, STP-R05)
- Contract `forge_status_sync` [http] pipelines -> forges (PIP-R08, PIP-R09, REP-R03, REP-R04)
  - idempotency: commit statuses reflect computed pipeline state from child step/workflow terminals (PIP-R08, NF01)

---
Gate status: OK
