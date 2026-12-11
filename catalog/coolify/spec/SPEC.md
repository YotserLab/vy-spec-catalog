# Spec (generated; do not edit)

**Self-hostable PaaS that builds, deploys and manages applications, services and databases on SSH-connected servers through Docker destinations, queued deployments and per-team access control.**  (size M)

**Users:** owner: Team owner; the only role that can delete the team, with full control over members and resources; admin: Team administrator; manages members, invitations, servers, resources and deployments; member: Team member; holds a default team-wide read grant that fine-grained access grants can extend; instance_admin: Admin or owner of the built-in root team who administers the whole instance across teams; api_client: External integration calling the REST API with a personal access token bound to a team, abilities and optional scopes

**Scope:** team membership roles, invitations, per-member access grants and API token abilities and scopes; SSH server onboarding, validation, Docker destinations, edge proxy and build capacity settings; project and environment hierarchy with application and service definitions, domains, build packs, health checks, limits and previews; deployment queue admission, concurrency limits, lifecycle, cancellation, restart and rollback; environment and shared variables, secret storage, injection and log redaction

**Out of scope:** user authentication mechanics (passwords, two-factor, OAuth, passkeys, sessions); cloud subscription, billing and Stripe payments that exist only in the managed offering; standalone database types, backup scheduling and S3 replica behavior; the service template catalog contents and compose parser internals; Sentinel monitoring, image scanning, managed DNS and cloud provider server provisioning; MCP tools, terminal access and Livewire dashboard screens

## teams (TEM) - Team membership roles, invitations, fine-grained access grants and personal access tokens with abilities and scopes.
- **Team**: id, name, personal_team, show_boarding
- **Member**: team_id, user_id, role, access
- **TeamInvitation**: uuid, team_id, email, role, via
- **ApiToken**: id, team_id, name, abilities, scopes, expires_at, paused_at
- `TEM-R01` Team membership role is member, admin or owner ranked in that order; only admins and owners may manage members and invitations, and only an owner may delete the team.
- `TEM-R02` The built-in team with id 0 is the instance root team; its admins and owners are instance admins with access to every team.
- `TEM-R03` A member without explicit grants holds a default team-wide read grant; each grant combines a scope (team, project, environment or a single resource) with one or more access levels.
- `TEM-R04` Access levels accumulate as write includes deploy, read:sensitive and read; deploy and read:sensitive each include read; delete includes only read; root includes every level.
- `TEM-R05` A team must always have at least one owner; when the last owner is gone the earliest admin, else the earliest member, is promoted to owner.
- `TEM-R06` A team invitation is unique per team and email, carries the role the invitee will get and is issued as a shareable link or an email.
- `TEM-R07` A user may belong to many teams; the active team is kept in the session and is forgotten when the user no longer belongs to it.
- `TEM-R08` An API token is bound to a team id and a set of abilities; requests resolve the team from the token and a token with the root ability bypasses ability checks.
- `TEM-R09` Token abilities are a subset of read, read:sensitive, deploy, write, delete and root; pre-existing tokens that could write were granted delete because write previously implied it.
- `TEM-R10` Rotating a token keeps its abilities, scopes and expiry while the previous secret stops working immediately.
- `TEM-R11` A token can never do more than its creator can do in the token team, re-checked on each request; exceeding access is denied and audit-logged.
- `TEM-R12` A team configures notification channels (Discord, Slack, Telegram, email, Pushover, generic webhook) and enables each channel per event type.

**Stories:**
- `TEM-UC01` [P1] Admin invites a new member to the team (TEM-R01, TEM-R06)
  - Given an email not yet invited to the team, when the admin creates an invitation with role member, then a link or email invitation is issued with that role
  - Given an email already invited to the team, when the admin repeats the invitation, then it is rejected by the team-email uniqueness
- `TEM-UC02` [P1] Member works inside the team with the default read grant (TEM-R03, TEM-R04, TEM-R07)
  - Given a member without explicit grants, when the member lists team resources, then team-wide read access applies
  - Given a member switched to a team they no longer belong to, when the session resolves the team, then the stale team is forgotten
- `TEM-UC03` [P1] API client deploys with a team-bound token (TEM-R08, TEM-R09, TEM-R11)
  - Given a token with the deploy ability for team T, when the client calls a deploy endpoint, then the request runs as team T
  - Given a token without the write ability, when the client calls a write endpoint, then it is denied with a missing abilities error
  - Given a member whose grants were reduced below the token abilities, when the token is used again, then it is denied and audit-logged
- `TEM-UC04` [P2] Owner manages roles and the team survives losing its last owner (TEM-R01, TEM-R05)
  - Given a team whose only owner was removed, when memberships are checked, then the earliest admin is promoted to owner
  - Given a member, when the member tries to delete the team, then it is denied because only the owner may delete
- `TEM-UC05` [P2] Admin rotates an exposed API token (TEM-R10)
  - Given an existing token, when its secret is rotated, then the old secret is rejected at once while abilities, scopes and expiry carry over

## servers (SRV) - SSH-connected servers, their validation pipeline, Docker network destinations, edge proxy and capacity settings.
- **Server**: uuid, name, description, ip, port, user, team_id, private_key_id, proxy, unreachable_count, unreachable_notification_sent, is_validating
- **ServerSetting**: server_id, is_reachable, is_usable, is_build_server, server_role, concurrent_builds, deployment_queue_limit, wildcard_domain, force_docker_cleanup, docker_cleanup_frequency, docker_cleanup_threshold, delete_unused_networks, delete_unused_volumes
- **PrivateKey**: id, team_id, name, private_key, fingerprint
- **Destination**: uuid, name, network, server_id
- `SRV-R01` A server connects over SSH with ip, port default 22, user default root and a team-owned private key; a non-root user must be able to run Docker through sudo.
- `SRV-R02` Validation runs in order SSH connection, supported OS, prerequisites, Docker Engine and Compose installed, then Docker Engine at least 24.0; a failure marks the server not usable.
- `SRV-R03` Two consecutive failed reachability checks mark the server unreachable and send one notification until it recovers.
- `SRV-R04` When a server is unreachable its applications, databases and services are marked exited without touching the remote containers.
- `SRV-R05` A destination is a Docker network on a server, unique per server and network pair; applications, services and databases deploy to a destination.
- `SRV-R06` Each server runs one managed edge proxy of type Traefik, Nginx, Caddy or NONE, tracked as exited or running; NONE means no proxy is managed.
- `SRV-R07` Server role is deployment, build or both; a build-only server runs builds but receives no proxy network and hosts no applications.
- `SRV-R08` concurrent_builds caps simultaneous builds on a server (default 2); queued deployments are assigned to the least-busy eligible build server.
- `SRV-R09` When a resource has no domain, the server wildcard domain generates a random subdomain, falling back to an sslip-style address derived from the server IP.
- `SRV-R10` The SSH host key is trusted when first verified; a later host-key change raises an alert until the new key is trusted again.
- `SRV-R11` Docker cleanup runs on a configurable frequency and disk-usage threshold, deleting unused networks and volumes only when their flags are enabled.
- `SRV-R12` Queued deployments of a deleted server can never start and are skipped by the queue.
- `SRV-R13` A server marked not usable cannot host new deployments until validation succeeds again.

**Stories:**
- `SRV-UC01` [P1] Admin adds a server and validates it for deployments (SRV-R01, SRV-R02, SRV-R13)
  - Given SSH credentials that connect, when validation runs, then OS, prerequisites and Docker Engine at least 24.0 are checked in order and the server becomes usable
  - Given Docker Engine below 24.0, when validation reaches the version check, then it fails and the server stays not usable
- `SRV-UC02` [P1] A server becomes unreachable during periodic checks (SRV-R03, SRV-R04)
  - Given two consecutive failed checks, when the second failure lands, then the server is unreachable and a single notification is sent
  - Given an unreachable server, when resource statuses are read, then they report exited
  - Given a recovered server, when the next check succeeds, then it becomes reachable and a later outage notifies again
- `SRV-UC03` [P2] Admin dedicates a server to builds (SRV-R07, SRV-R08)
  - Given a server with role build, when deployments pick a build server, then it receives builds up to its concurrent_builds limit
  - Given a build-only server, when proxy setup runs, then no proxy network is created on it
- `SRV-UC04` [P2] Resource gets an automatic domain from the server wildcard (SRV-R09)
  - Given a server with wildcard domain example.dev and a resource without a domain, when the FQDN is generated, then a random subdomain of example.dev is produced
  - Given no wildcard domain configured, when the FQDN is generated, then an sslip-style address from the server IP is used

## applications (APP) - Project and environment hierarchy, application and service definitions with domains, build packs, health checks, limits and pull request previews.
- **Project**: uuid, name, team_id
- **Environment**: id, project_id, name, description
- **Application**: uuid, name, fqdn, git_repository, git_branch, git_commit_sha, docker_registry_image_name, docker_registry_image_tag, build_pack, static_image, ports_exposes, ports_mappings, base_directory, health_check_path, health_check_return_code, health_check_interval, health_check_timeout, health_check_retries, limits_memory, limits_cpus, limits_cpu_shares, status, preview_url_template, destination, environment_id, private_key_id, source
- **ApplicationPreview**: uuid, application_id, pull_request_id, docker_registry_image_tag, fqdn, status
- **ApplicationSetting**: application_id, is_preview_deployments_enabled, is_auto_cancel_queued_deployments_enabled, is_auto_cancel_building_deployments_enabled
- **Service**: uuid, name, destination, environment_id
- States Application: exited -> running:healthy | running:unhealthy | degraded | exited
- States ApplicationPreview: exited -> running | exited
- `APP-R01` A project groups environments and an environment name is unique within its project.
- `APP-R02` An application FQDN is a comma-separated list of full URLs unique across applications; an empty FQDN deploys without public domains.
- `APP-R03` The build pack is one of nixpacks, static, dockerfile, dockercompose or railpack; the static pack serves through a configurable image defaulting to nginx:alpine.
- `APP-R04` The build target is the git repository plus branch plus commit, defaulting to HEAD; private repositories authenticate through a per-application deploy key or a connected Git app source.
- `APP-R05` The default health check is HTTP GET on path / at host localhost expecting status 200, every 5 seconds, with 5 seconds timeout, 10 retries and 5 seconds start period.
- `APP-R06` Memory and CPU limits default to 0 meaning unlimited; default swappiness is 60 and CPU shares are 1024.
- `APP-R07` Application status is a composite state and health pair such as running:healthy; with additional destination servers any differing per-server value reports degraded.
- `APP-R08` Preview deployments exist per pull request with their own unique FQDN generated from the preview URL template (default {{pr_id}}.{{domain}}) and require previews to be enabled.
- `APP-R09` Redirection between www and non-www domains is configured per application as both, www or non-www.
- `APP-R10` A service deploys a Docker Compose template parsed into named containers whose generated names append the resource UUID.
- `APP-R11` An application may deploy to additional servers beyond its primary destination; each additional server tracks its own composite status.
- `APP-R12` Exposed container ports are required; host port mappings are optional.
- `APP-R13` Install, build and start commands are optional per-application overrides applied by the build pack during the deployment.

**Stories:**
- `APP-UC01` [P1] Admin creates an application from a git repository on a destination (APP-R01, APP-R02, APP-R03, APP-R04, APP-R12)
  - Given a project environment and a destination, when the admin registers a repository, branch and exposed port, then the application is created targeting HEAD
  - Given a private repository, when the admin attaches a deploy key or a Git app source, then the application can clone it
  - Given a FQDN already used by another application, when it is saved, then uniqueness rejects it
- `APP-UC02` [P1] Admin deploys a service from a compose template (APP-R10)
  - Given a compose template, when the service is created, then its containers are named after each service plus the resource UUID
- `APP-UC03` [P1] Pull request opens a preview deployment (APP-R08, APP-R07)
  - Given previews enabled and a PR event, when the preview is created, then its FQDN is generated from the template with the pull request id
  - Given previews disabled, when a PR event arrives, then no preview deployment is created
- `APP-UC04` [P2] Application deploys to an additional server (APP-R11, APP-R07)
  - Given an application on two servers where one reports exited, when the status is read, then the combined status is degraded
- `APP-UC05` [P2] Admin tunes health checks and resource limits (APP-R05, APP-R06)
  - Given default settings, when the container health check runs, then GET localhost/ expects 200 with the documented interval, timeout, retries and start period
  - Given limits left at 0, when the container is created, then no memory or CPU cap is applied

## deployments (DPL) - Deployment queue admission and lifecycle, per-application and per-server concurrency, supersede and cancellation semantics, restart, rollback and git webhook triggers.
- **Deployment**: id, application_id, application_name, server_id, server_name, destination_id, deployment_uuid, deployment_url, pull_request_id, docker_registry_image_tag, commit, force_rebuild, status, is_webhook, is_api, is_mcp, restart_only, rollback, git_type, build_server_id, deploy_started_at, finished_at, logs
- States Deployment: queued -> in_progress -> finished | failed | cancelled-by-user | skipped
- `DPL-R01` A deployment moves from queued to in_progress, then to a final state of finished, failed, cancelled-by-user or skipped.
- `DPL-R02` Queueing deduplicates on application, commit, pull request and docker image tag; an identical queued or in-progress deployment answers skipped with the existing deployment uuid unless the request forces a rebuild, a rollback or an explicit override.
- `DPL-R03` A server holds at most deployment_queue_limit queued deployments (default 25); beyond that the request is rejected as queue_full.
- `DPL-R04` At most one deployment per application and pull request pair runs at a time, so a branch deployment and a pull request preview can run concurrently.
- `DPL-R05` A queued deployment starts only when a build slot is free on the least-busy candidate build server under its concurrent_builds limit.
- `DPL-R06` Admission runs in one transaction locking the application and server rows, so two concurrent requests cannot both observe an idle queue and start.
- `DPL-R07` cancel_previous accepts none, queued or building; queued cancels waiting deployments and building also stops builds in progress, limited to the same application, pull request and server.
- `DPL-R08` Cancellation applies only to webhook, API and MCP deployments; manual, restart and rollback deployments never cancel others and are never cancelled by them.
- `DPL-R09` A deployment that recorded deploy_started_at has started replacing containers and always runs to completion; cancellation is a conditional update that only wins before that point.
- `DPL-R10` Webhook deployments auto-cancel queued or building predecessors only when the application enables the matching auto-cancel setting; API and MCP deployments follow the explicit cancel_previous parameter.
- `DPL-R11` A restart redeploys the commit of the last successful deployment without pulling newer commits of the branch.
- `DPL-R12` A rollback redeploys a previously built image selected by its commit SHA tag instead of rebuilding from source.
- `DPL-R13` During a run the worker rechecks the queue row between remote commands and aborts when the status became cancelled-by-user.
- `DPL-R14` Deployment logs redact secret values, and commands that inline secrets run hidden so their output is not recorded.
- `DPL-R15` Git provider webhooks verify the configured secret before queueing a deployment: GitHub uses an HMAC SHA-256 signature over the body and GitLab compares its token in constant time.

**Stories:**
- `DPL-UC01` [P1] A git push webhook queues a deployment (DPL-R01, DPL-R02, DPL-R15)
  - Given a push event with a valid signature, when the webhook is processed, then a queued deployment is created for the pushed commit
  - Given the same commit already queued for the application, when the webhook repeats, then it answers skipped with the existing deployment uuid
  - Given an invalid signature, when the webhook arrives, then the request is rejected and audit-logged
- `DPL-UC02` [P1] API client deploys applications by uuid or tag (DPL-R02, DPL-R04, DPL-R05)
  - Given an application uuid and the deploy ability, when the client deploys with force, then a new deployment uuid is returned and the build skips the cache
  - Given one in-progress deployment for the application branch, when another is queued for the same pull request id, then it waits for a free build slot
- `DPL-UC03` [P1] User cancels a superseded deployment (DPL-R07, DPL-R08, DPL-R09, DPL-R13)
  - Given a newer deployment with cancel_previous queued, when the older one still waits, then it is marked cancelled-by-user
  - Given cancel_previous building on a build that already recorded deploy_started_at, when cancellation is attempted, then the build finishes anyway
  - Given a cancelled deployment, when the worker reaches the next remote command, then it aborts the run
- `DPL-UC04` [P2] Operator rolls back to a previous image (DPL-R11, DPL-R12)
  - Given a previous deployment with a stored image tag, when rollback is requested, then that image is redeployed without a rebuild
  - Given a branch that moved forward, when a restart is requested, then the last deployed commit runs again instead of HEAD
- `DPL-UC05` [P2] A burst of pushes collapses into the newest deployment (DPL-R10, DPL-R07)
  - Given auto-cancel building enabled and a build in progress, when a newer push arrives, then the older build is cancelled and the newer one starts after it stops

## variables (VAR) - Environment variables attached to resources, team/project/environment shared variables, locking and secret handling with log redaction.
- **EnvironmentVariable**: id, uuid, key, value, comment, resourceable_type, resourceable_id, is_preview, is_runtime, is_buildtime, is_literal, is_multiline, is_shared, is_shown_once, version
- **SharedEnvironmentVariable**: id, key, value, type, team_id, project_id, environment_id, server_id, is_shown_once
- `VAR-R01` Variable values are encrypted at rest and hidden from API responses unless the caller holds the read:sensitive ability.
- `VAR-R02` Locking a variable permanently hides its saved value in UI and API; the flag cannot be undone, but writing a new value replaces the locked one.
- `VAR-R03` A variable attaches polymorphically to an application, service or database, and its is_runtime and is_buildtime flags (both true by default) decide where it is injected.
- `VAR-R04` The is_preview flag scopes a variable to preview deployments; is_literal disables value interpolation and is_multiline preserves newlines.
- `VAR-R05` Shared variables are defined once at team, project or environment scope and injected into the resources below; key uniqueness is enforced per scope, with a dedicated index for team keys because NULL scope ids never conflict in a standard unique index.
- `VAR-R06` Magic COOLIFY_* variables such as FQDN, URL, BRANCH, RESOURCE_UUID and CONTAINER_NAME, plus SERVICE_FQDN_* and SERVICE_URL_* for compose services, are generated at deploy time from the resource and its domains.
- `VAR-R07` A variable key may exist in parallel for normal and for preview deployments and at different scopes without colliding.
- `VAR-R08` Secrets referenced from an external secret manager are resolved at deploy time, never stored, and their resolved values are redacted from deployment logs.
- `VAR-R09` A failed secret-manager fetch logs a warning because unresolved values cannot be redacted, and variables referencing missing shared variables warn in deployment logs.
- `VAR-R10` Deployments render the compose run with a generated .env file plus the injected COOLIFY_* set via --env-file.
- `VAR-R11` Changing a variable of a running resource takes effect on the next deployment or restart.
- `VAR-R12` A build-time-only variable is passed to the image build and excluded from the runtime environment.

**Stories:**
- `VAR-UC01` [P1] Admin configures runtime and build-time variables for an application (VAR-R03, VAR-R04, VAR-R12)
  - Given a variable with both flags true, when the application deploys, then it appears as a build argument and in the runtime environment
  - Given a build-time-only variable, when the container starts, then it is absent from the runtime environment
- `VAR-UC02` [P1] A team-level shared variable is injected into resources (VAR-R05, VAR-R07)
  - Given a team-scoped shared variable, when any resource of the team deploys, then the variable is injected without being redefined per resource
  - Given two requests creating the same team-scoped key in parallel, when both commit, then the unique index rejects one of them
- `VAR-UC03` [P1] Admin locks a sensitive variable (VAR-R01, VAR-R02)
  - Given a locked variable, when it is read back through the API, then the value is hidden
  - Given a locked variable, when a new value is written, then the saved value is replaced while still hidden
- `VAR-UC04` [P2] Preview-only variables differ from production values (VAR-R04, VAR-R07)
  - Given the same key marked is_preview, when a preview deployment runs, then the preview value is used and the normal value is untouched
- `VAR-UC05` [P2] A deploy resolves external secrets and keeps them out of logs (VAR-R08, VAR-R09)
  - Given a variable referencing a secret manager, when the deployment runs, then the resolved value reaches the environment and is redacted from the log
  - Given a failed secret fetch, when the deployment logs, then a warning records that the value could not be resolved or redacted

## Non-functional
- `NF01` Every tenant resource is scoped to a team; API and UI resolve the actor team and return 404 for resources of other teams.
- `NF02` Secrets (variable values, tokens, private keys, drain configs) are stored encrypted and redacted from deployment logs and API responses unless the caller holds read:sensitive.
- `NF03` Remote operations run over SSH on the target server; the observed state of remote containers is the source of truth for resource status.
- `NF04` Public resource identifiers exposed to clients are UUIDs; sequential ids stay internal.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream coollabsio/coolify at commit e76d63ce9a227cc4a1c014688303ec4f3c2eeaba on main; coverage is partial.
- `A02` Rules describe the self-hosted core; cloud-only behavior such as plan limits is noted only where it gates a shared code path.
- `A03` Docker destinations only; Swarm destination fields exist in the schema but Swarm orchestration behavior is out of scope.

## Constraints
- **team**: Coolify maintainers (coollabsio) and self-hosting platform operators
- **deadline**: na: rolling upstream releases without fixed deadlines
- **budget_monthly**: na: open-source self-hosted PaaS; operators fund their own servers
- **infra_allowed**: ['php-8.4', 'laravel', 'livewire', 'postgresql', 'redis', 'docker', 'ssh', 'docker-compose']
- **infra_forbidden**: ['kubernetes', 'docker-swarm']

## Technical plan
- **backend**: Laravel 12 monolith on PHP 8.4
- **ui**: Livewire 3 components with Blade views
- **database**: PostgreSQL (pgsql driver)
- **queue_cache**: Redis-backed Laravel queues, cache and Horizon
- **deploy_plane**: Docker over SSH with docker-compose for services
- **edge_proxy**: Traefik, Nginx, Caddy or NONE per server
- **api**: REST API authenticated by Sanctum personal access tokens
- `D01` Team-scoped multi-tenancy with UUID public identifiers
  - because: NF01 and NF04 resolve every resource through the actor team and expose UUIDs; rejected per-user tenancy; accepted_loss: cross-team queries are impossible by design; revisit_when: federation between instances is requested
  - rejected: per-user or per-resource tenancy without teams
  - accepted_loss: resources cannot span teams
  - revisit_when: cross-instance federation is required
- `D02` SSH plus Docker as the only deployment plane
  - because: NF03 makes remote container state the source of truth and constraints.infra_allowed lists docker and ssh; rejected agent-based push deployment; accepted_loss: SSH reachability is a hard dependency; revisit_when: daemonless deploy mechanisms emerge
  - rejected: agent-based push deployment to targets
  - accepted_loss: deploys require SSH reachability to the server
  - revisit_when: a daemonless or agent-pull model is adopted
- `D03` Encrypted-at-rest variables gated by read:sensitive
  - because: NF02 and VAR-R01 encrypt values and redact them from logs and API responses; rejected plaintext environment storage; accepted_loss: secret-manager values resolve only at deploy time; revisit_when: external secret managers proliferate
  - rejected: plaintext or UI-visible secret storage
  - accepted_loss: secrets resolve late, at deploy time
  - revisit_when: secret-manager integrations multiply
- `D04` Queued deployments with deduplication and per-server concurrency caps
  - because: DPL-R02, DPL-R03 and DPL-R06 admit deployments in one transaction under server limits; rejected synchronous deploy execution; accepted_loss: queue latency before builds start; revisit_when: deploy volume saturates workers
  - rejected: synchronous in-request deployments
  - accepted_loss: deployments wait in queue behind concurrency limits
  - revisit_when: queue depth routinely saturates build capacity

## Data model
- **Project**: uuid: uuid, name: string, team_id: int
  - team_id -> Team (many-to-one)
  - project_id -> Environment (one-to-many)
- **Environment**: id: int, project_id: int, name: string, description: string
  - project_id -> Project (many-to-one)
  - environment_id -> Application (one-to-many)
  - environment_id -> Service (one-to-many)
- **Application**: uuid: uuid, name: string, fqdn: string, git_repository: string, git_branch: string, git_commit_sha: string, docker_registry_image_name: string, docker_registry_image_tag: string, build_pack: enum, static_image: string, ports_exposes: int[], ports_mappings: string, base_directory: string, health_check_path: string, health_check_return_code: int, health_check_interval: int, health_check_timeout: int, health_check_retries: int, limits_memory: string, limits_cpus: string, limits_cpu_shares: int, status: string, preview_url_template: string, destination: uuid, environment_id: int, private_key_id: int, source: enum
  - environment_id -> Environment (many-to-one)
  - destination -> Destination (many-to-one)
  - private_key_id -> PrivateKey (many-to-one)
  - application_id -> ApplicationPreview (one-to-many)
  - application_id -> ApplicationSetting (one-to-one)
  - application_id -> Deployment (one-to-many)
  - resourceable_id -> EnvironmentVariable (one-to-many)
- **ApplicationPreview**: uuid: uuid, application_id: int, pull_request_id: int, docker_registry_image_tag: string, fqdn: string, status: string
  - application_id -> Application (many-to-one)
- **ApplicationSetting**: application_id: int, is_preview_deployments_enabled: bool, is_auto_cancel_queued_deployments_enabled: bool, is_auto_cancel_building_deployments_enabled: bool
  - application_id -> Application (one-to-one)
- **Service**: uuid: uuid, name: string, destination: uuid, environment_id: int
  - environment_id -> Environment (many-to-one)
  - destination -> Destination (many-to-one)
  - application_id -> Deployment (one-to-many)
- **Deployment**: id: int, application_id: int, application_name: string, server_id: int, server_name: string, destination_id: uuid, deployment_uuid: uuid, deployment_url: string, pull_request_id: int, docker_registry_image_tag: string, commit: string, force_rebuild: bool, status: enum, is_webhook: bool, is_api: bool, is_mcp: bool, restart_only: bool, rollback: bool, git_type: string, build_server_id: int, deploy_started_at: timestamp, finished_at: timestamp, logs: text
  - application_id -> Application (many-to-one)
  - server_id -> Server (many-to-one)
  - destination_id -> Destination (many-to-one)
- **Server**: uuid: uuid, name: string, description: string, ip: string, port: int, user: string, team_id: int, private_key_id: int, proxy: enum, unreachable_count: int, unreachable_notification_sent: bool, is_validating: bool
  - team_id -> Team (many-to-one)
  - private_key_id -> PrivateKey (many-to-one)
  - uuid -> ServerSetting (one-to-one)
  - server_id -> Destination (one-to-many)
  - server_id -> Deployment (one-to-many)
- **ServerSetting**: server_id: int, is_reachable: bool, is_usable: bool, is_build_server: bool, server_role: enum, concurrent_builds: int, deployment_queue_limit: int, wildcard_domain: string, force_docker_cleanup: bool, docker_cleanup_frequency: string, docker_cleanup_threshold: int, delete_unused_networks: bool, delete_unused_volumes: bool
  - server_id -> Server (one-to-one)
- **PrivateKey**: id: int, team_id: int, name: string, private_key: text, fingerprint: string
  - team_id -> Team (many-to-one)
  - private_key_id -> Server (one-to-many)
  - private_key_id -> Application (one-to-many)
- **Destination**: uuid: uuid, name: string, network: string, server_id: int
  - server_id -> Server (many-to-one)
  - destination -> Application (one-to-many)
  - destination -> Service (one-to-many)
  - destination_id -> Deployment (one-to-many)
- **Team**: id: int, name: string, personal_team: bool, show_boarding: bool
  - team_id -> Member (one-to-many)
  - team_id -> TeamInvitation (one-to-many)
  - team_id -> ApiToken (one-to-many)
  - team_id -> Project (one-to-many)
  - team_id -> Server (one-to-many)
  - team_id -> PrivateKey (one-to-many)
  - team_id -> SharedEnvironmentVariable (one-to-many)
- **Member**: team_id: int, user_id: int, role: enum, access: map
  - team_id -> Team (many-to-one)
- **TeamInvitation**: uuid: uuid, team_id: int, email: string, role: enum, via: string
  - team_id -> Team (many-to-one)
- **ApiToken**: id: int, team_id: int, name: string, abilities: string[], scopes: string[], expires_at: timestamp, paused_at: timestamp
  - team_id -> Team (many-to-one)
- **EnvironmentVariable**: id: int, uuid: uuid, key: string, value: text, comment: string, resourceable_type: string, resourceable_id: int, is_preview: bool, is_runtime: bool, is_buildtime: bool, is_literal: bool, is_multiline: bool, is_shared: bool, is_shown_once: bool, version: int
  - resourceable_id -> Application (many-to-one)
  - resourceable_id -> Service (many-to-one)
- **SharedEnvironmentVariable**: id: int, key: string, value: text, type: string, team_id: int, project_id: int, environment_id: int, server_id: int, is_shown_once: bool
  - team_id -> Team (many-to-one)
  - project_id -> Project (many-to-one)
  - environment_id -> Environment (many-to-one)
  - server_id -> Server (many-to-one)

## Contracts
- Contract `rest-api` [http] teams -> coolify-api-clients -> coolify-dashboard (T, E, M, -, R, 0, 8, ,,  , T, E, M, -, R, 0, 9, ,,  , T, E, M, -, R, 1, 0, ,,  , T, E, M, -, R, 1, 1)
  - idempotency: token abilities re-checked per request; rotated tokens invalidate the old secret (TEM-R10, TEM-R11)
- Contract `deploy-queue` [queue] deployments -> servers (D, P, L, -, R, 0, 1, ,,  , D, P, L, -, R, 0, 2, ,,  , D, P, L, -, R, 0, 3, ,,  , D, P, L, -, R, 0, 5, ,,  , D, P, L, -, R, 0, 6, ,,  , D, P, L, -, R, 1, 3)
  - idempotency: queue admission deduplicates on application, commit, PR and image tag (DPL-R02)
  - on_failure: queued rows of deleted or unusable servers are skipped; cancellation honored between remote commands (DPL-R13, SRV-R12)
- Contract `ssh-remote-ops` [http] servers -> ssh-target-servers (S, R, V, -, R, 0, 1, ,,  , S, R, V, -, R, 0, 2, ,,  , S, R, V, -, R, 0, 3, ,,  , S, R, V, -, R, 1, 0)
  - idempotency: SSH host key trusted on first verification; later changes raise alerts (SRV-R10)
- Contract `git-webhooks` [http] deployments -> github -> gitlab (D, P, L, -, R, 1, 0, ,,  , D, P, L, -, R, 1, 5)
  - idempotency: webhook secret verified before queueing; HMAC SHA-256 for GitHub (DPL-R15)
  - on_failure: invalid signatures rejected before any deployment is queued
- Contract `secret-resolution` [job] variables -> deployments -> applications (V, A, R, -, R, 0, 1, ,,  , V, A, R, -, R, 0, 8, ,,  , V, A, R, -, R, 0, 9, ,,  , V, A, R, -, R, 1, 0)
  - idempotency: external secret values resolved at deploy time, never stored (VAR-R08)
  - on_failure: failed fetch logs a warning because unresolved values cannot be redacted (VAR-R09)
- Contract `health-monitoring` [job] applications -> servers (A, P, P, -, R, 0, 5, ,,  , A, P, P, -, R, 0, 7, ,,  , S, R, V, -, R, 0, 3, ,,  , S, R, V, -, R, 0, 4)
  - idempotency: composite status:health pair per application (APP-R07)
  - on_failure: unreachable server marks resources exited without touching remote state (SRV-R04)
- Contract `team-notifications` [event] teams -> discord -> slack -> telegram -> email -> pushover (T, E, M, -, R, 1, 2, ,,  , S, R, V, -, R, 0, 3)
  - idempotency: one unreachable notification until the server recovers (SRV-R03)
  - on_failure: notification delivery failures do not block team or deployment operations

---
Gate status: OK
