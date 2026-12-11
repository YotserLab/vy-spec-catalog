# Spec (generated; do not edit)

**Container management platform that centralizes Docker, Kubernetes, Swarm, ACI and edge environments with stack deployment, GitOps sync, RBAC teams and edge agents.**  (size L)

**Users:** admin: Portainer administrator who manages environments, users, teams, registries, settings and global policies; standard_user: Regular user restricted to environments and resources granted via teams, roles or resource controls; team_leader: Team member with leader role able to manage team membership and team-scoped resources; edge_device: Remote host running a Portainer agent that connects outbound to Portainer for edge management; ci_automation: Automation authenticating with a user API key to manage stacks and environments

**Scope:** Environment (endpoint) model: Docker, agent, Kubernetes, Azure and edge types, status, groups, tags, TLS and snapshots; Stack lifecycle: Swarm, Compose and Kubernetes stacks, deployment statuses, env vars, prune, redeploy and rollback; GitOps stacks: git sources, polling intervals, webhook-triggered auto-update and per-stack webhooks; Edge management: edge agents check-in, edge stacks per-environment status, edge jobs with cron schedules and log collection; Access control: admin/standard users, built-in and custom roles, resource controls, teams, memberships and endpoint access policies; Accounts and authentication: user lifecycle, internal/LDAP/OAuth methods, API keys and JWT sessions; Registries and templates: container registry credentials, per-endpoint access and custom application templates

**Out of scope:** Kubernetes custom resource internals beyond how stacks and Helm charts are applied; Agent binary internals and tunnel protocol details beyond check-in and status semantics; Frontend Angular/React component internals; Business Edition extensions (LDAP team sync details are noted only where shared with CE); Backup/restore schedule internals beyond the schedule entity

## environments (ENV) - Environment (endpoint) model: connection types, up/down status, groups, tags, TLS configuration, snapshots, edge association and check-in heartbeat.
- **Endpoint**: id, name, type, container_engine, url, public_url, group_id, tag_ids, status, tls_config, kubernetes, edge_id, edge_key, edge_checkin_interval, last_check_in_date, heartbeat, user_access_policies, team_access_policies, snapshots
- **EndpointGroup**: id, name, description, user_access_policies, team_access_policies, tag_ids
- **Tag**: id, name, endpoints, endpoint_groups
- States Endpoint: absent -> provisioning -> up | down | error
- `ENV-R01` An environment connects Portainer to a Docker host, Docker agent, Kubernetes cluster, Azure or edge agent via type, URL and TLS configuration.
- `ENV-R02` Environment types are Docker direct, agent on Docker, Azure, edge agent on Docker, local Kubernetes, agent on Kubernetes and edge agent on Kubernetes.
- `ENV-R03` Environment status is Up when reachable or Down when unreachable; creation marks it Up optimistically.
- `ENV-R04` Environment names must be unique across all environments.
- `ENV-R05` Groups organize environments and carry their own user and team access policies independent of member endpoints.
- `ENV-R06` Tags are free-form labels that can be attached to environments or environment groups for filtering.
- `ENV-R07` TLS configuration stores CA, certificate and key material required for secure connections to the environment.
- `ENV-R08` Snapshots capture Docker or Kubernetes state at a point in time for offline inspection of containers, volumes and networks.
- `ENV-R09` Edge environments associate an EdgeID and EdgeKey; the agent polls Portainer on edge_checkin_interval seconds.
- `ENV-R10` last_check_in_date and heartbeat track the most recent agent check-in used to derive edge environment health.
- `ENV-R11` public_url is the address where containers published by the environment are reachable by users.
- `ENV-R12` Deleting an environment removes it and cleans up its endpoint relations, registry access entries and access policies.

**Stories:**
- `ENV-UC01` [P1] Admin registers a Docker environment over TLS (ENV-R01, ENV-R03, ENV-R07)
  - Given URL tcp://docker:2376 with TLS certs, when the environment is created, then it appears with status Up and TLS config stored
- `ENV-UC02` [P1] Admin groups environments for a customer (ENV-R05, ENV-R06)
  - Given group 'customer-a' with a tag, when environments are added, then members of the group inherit its access policies
- `ENV-UC03` [P2] Admin inspects environment state via snapshot (ENV-R08)
  - Given a running Docker environment, when a snapshot is requested, then container, volume and network inventory is captured
- `ENV-UC04` [P2] Edge device checks in periodically (ENV-R09, ENV-R10)
  - Given an edge environment with checkin interval 5s, when the agent polls, then last_check_in_date updates and heartbeat stays true

## stacks (STK) - Stack lifecycle: Swarm, Compose and Kubernetes stack types, deployment status transitions, environment variables, git-backed sources with auto-update webhooks, prune and redeploy.
- **Stack**: id, name, type, endpoint_id, status, deployment_status, env, prune, pull_image, file_content, entry_point, source_id, auto_update, resource_control, creation_date, update_date
- **StackOption**: prune, pull_image, env
- **Source**: id, name, type, git, registry, helm, interval, public, administrators_only, user_accesses, team_accesses, status, status_error
- States Stack: absent -> deploying -> active | error | inactive
- `STK-R01` Stacks deploy multi-container applications on an environment as Swarm stack, Docker Compose stack or Kubernetes stack.
- `STK-R02` Stack status is Active when deployed and running, Inactive when intentionally stopped, Deploying during deployment and Error on failure.
- `STK-R03` Deployment records an ordered history of status transitions including Deploying, Active and Error entries with messages.
- `STK-R04` Stack creation accepts inline file content or a git repository reference resolved through a Source record.
- `STK-R05` Environment variables are passed to the stack at deploy time and stored with the stack definition.
- `STK-R06` prune removes orphaned resources no longer defined in the compose file; pull_image forces image refresh before deploy.
- `STK-R07` Git-backed stacks poll the repository on the Source interval or redeploy when the per-stack webhook URL is called.
- `STK-R08` auto_update settings include force_update to ignore repo changes and force_pull_image to refresh images on sync.
- `STK-R09` A failed deployment sets stack status Error with the failure message so the stack can be retried instead of stuck in Deploying.
- `STK-R10` Stacks support redeploy with updated env vars and rollback to a previous deployment within the deployment history.
- `STK-R11` Stack access is governed by ResourceControl granting read-write or public access to users, teams or administrators only.
- `STK-R12` Kubernetes stacks deploy via kubectl manifests or Helm charts; helm_atomic enables rollback on failure.

**Stories:**
- `STK-UC01` [P1] Admin deploys a compose stack from inline file (STK-R01, STK-R02, STK-R05)
  - Given compose YAML with env vars, when deployed to an environment, then stack status becomes Active and containers run
- `STK-UC02` [P1] Admin creates a git-backed stack with auto-update (STK-R04, STK-R07, STK-R08)
  - Given a git source with webhook UUID, when the webhook URL is called after a push, then the stack redeploys latest code
- `STK-UC03` [P2] Deployment fails and is retried (STK-R03, STK-R09, STK-R10)
  - Given a bad image reference, when deploy fails, then status becomes Error with message and redeploy can retry
- `STK-UC04` [P2] Admin restricts stack visibility via resource control (STK-R11)
  - Given a stack with team access read-write, when a team member opens it, then full manage actions are available

## edge (EDG) - Edge computing: edge agents check-in and tunnel status, edge stacks deployed per environment group with status lifecycle, edge jobs with cron schedules and log collection.
- **EdgeStack**: id, name, edge_groups, status, deployment_type, version, file_content, env, creation_date, update_date
- **EdgeStackStatus**: endpoint_id, status, details, version, deployment_type
- **EdgeJob**: id, name, script_path, cron_expression, recurring, version, endpoints, edge_groups, group_logs_collection
- **EdgeGroup**: id, name, endpoints
- States EdgeStackStatus: Pending -> DeploymentReceived -> ImagesPulled -> Running -> Completed | Error | RollingBack -> RolledBack
- `EDG-R01` Edge stacks deploy Docker Compose applications to groups of edge environments connected through agents.
- `EDG-R02` Edge stack status is tracked per environment through a lifecycle of Pending, DeploymentReceived, ImagesPulled, Running, Completed, Error, RollingBack and RolledBack.
- `EDG-R03` Edge stack versioning ensures each environment reports which version it runs; mismatched versions trigger redeployment.
- `EDG-R04` Edge jobs run shell scripts on edge environments on a cron schedule and support recurring execution.
- `EDG-R05` Edge jobs target either individual endpoints or edge groups; group jobs fan out to all member endpoints.
- `EDG-R06` Edge jobs can collect task logs per endpoint, marked by LogsStatus, retrievable through the task logs endpoints.
- `EDG-R07` Edge groups organize endpoints for bulk stack deployment and job targeting independent of environment groups.
- `EDG-R08` Edge agent tunnels report IDLE or REQUIRED management states based on pending deployments.
- `EDG-R09` Deploying an edge stack records a deployment type (compose) and pushes the stack file to each target agent.
- `EDG-R10` Removing an edge stack marks environments Removed after the agent confirms teardown.

**Stories:**
- `EDG-UC01` [P1] Admin deploys edge stack to a fleet of devices (EDG-R01, EDG-R02, EDG-R07)
  - Given edge group with 10 endpoints, when edge stack deploys, then each endpoint reports Running status independently
- `EDG-UC02` [P1] Admin schedules recurring edge job for maintenance (EDG-R04, EDG-R05)
  - Given a cron expression '0 3 * * *', when time passes, then the script runs on all target endpoints
- `EDG-UC03` [P2] Admin collects logs from a failed edge job (EDG-R06)
  - Given a completed job with CollectLogs enabled, when task logs are inspected, then per-endpoint logs are returned
- `EDG-UC04` [P2] Device goes offline during deployment (EDG-R02, EDG-R08)
  - Given an endpoint that misses check-ins, when deployment is pending, then its tunnel reports REQUIRED and status stays non-terminal

## access (ACC) - Authorization model: admin and standard user roles, built-in and custom roles with authorizations, resource controls on Docker resources, teams and memberships, and per-endpoint access policies.
- **Role**: id, name, description, authorizations, priority
- **ResourceControl**: id, resource_id, sub_resource_ids, type, user_accesses, team_accesses, public, administrators_only, system
- **Team**: id, name, deny_portainer_access
- **TeamMembership**: id, user_id, team_id, role
- **AccessPolicy**: user_id, team_id, access_level
- States TeamMembership: absent -> member -> leader
- `ACC-R01` Users are either administrators with full access or standard users limited to granted resources.
- `ACC-R02` Roles bundle named authorizations; built-in roles include administrator, helpdesk (read-only) and read-only, and admins can define custom roles.
- `ACC-R03` Resource controls attach access policies to Docker resources such as containers, services, volumes, networks, stacks, secrets and templates.
- `ACC-R04` A resource control grants read-write access per user or team, can be marked public for all users, or administrators-only.
- `ACC-R05` ResourceControl sub_resource_ids propagate the same access policy to child resources of a stack or service.
- `ACC-R06` Teams group users; a user may belong to multiple teams and each membership has a role of leader or member.
- `ACC-R07` Team leaders manage team membership and team-scoped resources; members consume granted access.
- `ACC-R08` Endpoints and endpoint groups carry user and team access policies that gate which environments a standard user can see.
- `ACC-R09` DenyPortainerAccess on a team blocks its members from Portainer management features in Business/Enterprise editions.
- `ACC-R10` Administrators bypass resource controls and see all environments and resources.
- `ACC-R11` Authorization checks evaluate the caller's role, team memberships and resource-control grants per request.

**Stories:**
- `ACC-UC01` [P1] Admin creates a helpdesk role for read-only access (ACC-R02, ACC-R03)
  - Given a custom role with only read authorizations, when assigned to a user, then they can inspect but not modify containers
- `ACC-UC02` [P1] Team granted access to one environment only (ACC-R06, ACC-R08, ACC-R11)
  - Given team 'ops' with access policy on endpoint 3, when a member lists endpoints, then only endpoint 3 is visible
- `ACC-UC03` [P2] Stack resource control inherits to containers (ACC-R03, ACC-R05)
  - Given a stack with a resource control granting team read-write, when containers are listed, then the same team can access them
- `ACC-UC04` [P3] Public resource shared with all users (ACC-R04)
  - Given a template marked public, when any standard user opens it, then access is granted without explicit grant

## users (USR) - User accounts and authentication: admin/standard roles, internal/LDAP/OAuth methods, password handling, API keys, JWT tokens and theme settings.
- **User**: id, username, password, role, token_issue_at, theme_settings, use_cache
- **APIKey**: id, user_id, description, prefix, digest, date_created, last_used
- **JWTToken**: user_id, token, issued_at
- States APIKey: active -> revoked
- `USR-R01` The first user created is the initial administrator; subsequent users are standard users unless promoted.
- `USR-R02` Authentication methods are internal (Portainer password), LDAP or OAuth/OIDC configured at system level.
- `USR-R03` With OAuth or LDAP authentication, only the initial admin can log in until the auth method is fully configured.
- `USR-R04` LDAP authentication can auto-create users and sync team memberships from LDAP groups when enabled.
- `USR-R05` Passwords are stored hashed and never returned by the API; token_issue_at invalidates sessions on password change.
- `USR-R06` API keys belong to a user, expose a 7-character prefix, store a SHA256 digest of the raw key and record last_used.
- `USR-R07` API keys authenticate requests as their owning user and inherit that user's role and grants.
- `USR-R08` JWT tokens are issued on login and carry the user identity for session authentication.
- `USR-R09` Deleting a user removes the account, its API keys and team memberships.
- `USR-R10` User theme settings store UI color preference per account and are editable by the user.

**Stories:**
- `USR-UC01` [P1] Admin creates a standard user account (USR-R01, USR-R05)
  - Given admin creates user 'bob' with password, when bob logs in, then he gets a JWT and standard-user access only
- `USR-UC02` [P1] User generates an API key for automation (USR-R06, USR-R07)
  - Given user creates API key 'ci', when a request uses the raw key, then it authenticates as that user
- `USR-UC03` [P2] Organization switches to OAuth SSO (USR-R02, USR-R03, USR-R04)
  - Given OAuth configured with auto-create users, when a new employee logs in via IdP, then a user account is provisioned automatically
- `USR-UC04` [P3] User changes password to invalidate sessions (USR-R05, USR-R08)
  - Given password updated, when token_issue_at bumps, then previously issued JWTs are rejected

## registries (REG) - Container registries and templates: registry types and credentials, per-endpoint and Kubernetes namespace access policies, and custom application templates.
- **Registry**: id, type, name, url, base_url, authentication, username, password, management_configuration, gitlab, github, quay, ecr, registry_accesses
- **CustomTemplate**: id, title, description, type, platform, project_path, entry_point, type_stack, resource_control, git_config, edge_template
- **TemplateRepository**: url, reference_name, username, password, ssl
- States Registry: absent -> configured -> deleted
- `REG-R01` Registries connect to image repositories of types Quay, Azure, custom, GitLab, ProGet, DockerHub and ECR with optional authentication.
- `REG-R02` Registry credentials store username/password or cloud-specific secrets and are used when pulling images for stacks.
- `REG-R03` Per-endpoint registry access policies grant users and teams pull access on Docker environments.
- `REG-R04` On Kubernetes, registry access is granted per namespace; users with access to the same namespace inherit registry access.
- `REG-R05` Custom templates define reusable stack or container definitions with title, type, platform, entry point and optional git config.
- `REG-R06` Templates can be administrators-only, public, or restricted via resource control to users and teams.
- `REG-R07` Edge templates are flagged for use as edge stack templates and carry compose file content.
- `REG-R08` Template repositories reference external git or registry sources with optional credentials and SSL settings.
- `REG-R09` Deleting an environment removes its entries from every registry's per-endpoint access map.
- `REG-R10` Registry management configuration optionally enables querying the registry API via a management extension.

**Stories:**
- `REG-UC01` [P1] Admin registers a private Docker registry (REG-R01, REG-R02)
  - Given registry type custom with URL and credentials, when a stack pulls an image, then the registry authenticates the pull
- `REG-UC02` [P1] Team granted pull access to registry on one endpoint (REG-R03)
  - Given registry access policy for endpoint 5 granting team 'ops', when members deploy stacks there, then private images resolve
- `REG-UC03` [P2] Admin shares a compose template publicly (REG-R05, REG-R06)
  - Given a public custom template, when any standard user creates a stack from it, then deployment proceeds
- `REG-UC04` [P3] Kubernetes namespace inherits registry access (REG-R04)
  - Given namespace 'prod' granted on a registry, when a user with prod access deploys, then image pull credentials are injected

## Non-functional
- `NF01` Environment status is polled and cached; edge environments report status through agent check-ins instead of direct polling.
- `NF02` Mutating operations on environments and stacks are authorized per request through a security layer evaluating user, team and resource-control policies.
- `NF03` Credentials for registries, TLS certificates and API keys are stored encrypted and never returned in list responses.
- `NF04` Stack deployments are asynchronous; the API records deployment status transitions that clients poll or observe.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream portainer/portainer at commit 1029039a9a0584c0e018ab6db26865e4616d4c4b on branch release/2.45.
- `A02` Coverage focuses on the Go API backend (api/) for environments, stacks, edge, RBAC, users and registries; frontend and agent internals are out of scope.
- `A03` Portainer Community Edition is licensed under zlib; Business/Enterprise-only features are noted but not specified in depth.

## Constraints
- **team**: na: cataloged upstream project (portainer/portainer); no delivery team
- **deadline**: na: no deadline; continuously developed open-source project
- **budget_monthly**: na: self-hosted open-source project; no budget constraint
- **infra_allowed**: ['single container deployment of the Portainer server', 'embedded bbolt database, no external datastore', 'outbound-only connections from edge agents to the server (NF01)', 'user-managed Docker, Swarm, Kubernetes, Azure and edge environments as endpoints']
- **infra_forbidden**: ['dedicated database server', 'message broker', 'service-mesh']

## Technical plan
- **backend**: Go, clean architecture (api -> services -> dataservices)
- **database**: embedded bbolt (BoltDB), no external datastore
- **frontend**: React + TypeScript with webpack (plus legacy AngularJS admin)
- **auth**: JWT sessions, internal/LDAP/OAuth-OIDC, SHA256 API keys
- **edge**: Go edge agent holding an outbound tunnel to the server
- **deploy**: single container image; docker-compose for the server
- `D01` Store all server state in embedded bbolt
  - because: single-container deployment with zero external dependencies (constraints.infra_allowed)
  - rejected: an external SQL database such as PostgreSQL or MySQL
  - accepted_loss: no multi-node HA without an external store
  - revisit_when: HA deployments require shared state across nodes
- `D02` Model every managed target — Docker, Swarm, Kubernetes, Azure and edge — as one Endpoint abstraction
  - because: environment abstraction is the product core and Kubernetes endpoint support is justified by constraints.infra_allowed; per-request authorization stays uniform (NF02)
  - rejected: separate per-orchestrator products or APIs
  - accepted_loss: the Endpoint abstraction must absorb provider quirks
  - revisit_when: a provider needs capabilities outside the abstraction
- `D03` Let edge agents connect outbound-only through a tunnel to the server
  - because: edge sites behind NAT need no inbound firewall rules (NF01)
  - rejected: requiring inbound connectivity per edge site
  - accepted_loss: all edge traffic is multiplexed over the agent tunnel
  - revisit_when: tunnel throughput limits large file or log transfers
- `D04` Deploy stacks asynchronously with recorded status transitions
  - because: long deployments cannot block HTTP requests; clients poll the recorded status (NF04)
  - rejected: synchronous deploy requests held open until completion
  - accepted_loss: clients must poll deployment status
  - revisit_when: push notifications via websocket or SSE become necessary

## Data model
- **Role**: id, name, description, authorizations, priority
- **ResourceControl**: id, resource_id, sub_resource_ids, type, user_accesses, team_accesses, public, administrators_only, system
  - user_accesses -> User (many-to-many)
  - team_accesses -> Team (many-to-many)
- **Team**: id, name, deny_portainer_access
  - team_id -> TeamMembership (one-to-many)
  - team_id -> AccessPolicy (one-to-many)
- **TeamMembership**: id, user_id, team_id, role
  - team_id -> Team (many-to-one)
  - user_id -> User (many-to-one)
- **AccessPolicy**: user_id, team_id, access_level
  - user_id -> User (many-to-one)
  - team_id -> Team (many-to-one)
- **EdgeStack**: id, name, edge_groups, status, deployment_type, version, file_content, env, creation_date, update_date
  - edge_groups -> EdgeGroup (many-to-many)
- **EdgeStackStatus**: endpoint_id, status, details, version, deployment_type
  - endpoint_id -> Endpoint (many-to-one)
- **EdgeJob**: id, name, script_path, cron_expression, recurring, version, endpoints, edge_groups, group_logs_collection
  - endpoints -> Endpoint (many-to-many)
  - edge_groups -> EdgeGroup (many-to-many)
- **EdgeGroup**: id, name, endpoints
  - endpoints -> Endpoint (many-to-many)
- **Endpoint**: id, name, type, container_engine, url, public_url, group_id, tag_ids, status, tls_config, kubernetes, edge_id, edge_key, edge_checkin_interval, last_check_in_date, heartbeat, user_access_policies, team_access_policies, snapshots
  - group_id -> EndpointGroup (many-to-one)
  - tag_ids -> Tag (many-to-many)
  - endpoint_id -> EdgeStackStatus (one-to-many)
  - endpoint_id -> Stack (one-to-many)
- **EndpointGroup**: id, name, description, user_access_policies, team_access_policies, tag_ids
  - group_id -> Endpoint (one-to-many)
  - tag_ids -> Tag (many-to-many)
- **Tag**: id, name, endpoints, endpoint_groups
  - endpoints -> Endpoint (many-to-many)
  - endpoint_groups -> EndpointGroup (many-to-many)
- **Registry**: id, type, name, url, base_url, authentication, username, password, management_configuration, gitlab, github, quay, ecr, registry_accesses
  - registry_accesses -> Endpoint (many-to-many)
- **CustomTemplate**: id, title, description, type, platform, project_path, entry_point, type_stack, resource_control, git_config, edge_template
  - resource_control -> ResourceControl (many-to-one)
- **TemplateRepository**: url, reference_name, username, password, ssl
- **Stack**: id, name, type, endpoint_id, status, deployment_status, env, prune, pull_image, file_content, entry_point, source_id, auto_update, resource_control, creation_date, update_date
  - endpoint_id -> Endpoint (many-to-one)
  - source_id -> Source (many-to-one)
  - resource_control -> ResourceControl (many-to-one)
- **StackOption**: prune, pull_image, env
  - env -> Stack (one-to-one)
- **Source**: id, name, type, git, registry, helm, interval, public, administrators_only, user_accesses, team_accesses, status, status_error
  - source_id -> Stack (one-to-many)
  - user_accesses -> User (many-to-many)
  - team_accesses -> Team (many-to-many)
- **User**: id, username, password, role, token_issue_at, theme_settings, use_cache
  - user_id -> APIKey (one-to-many)
  - user_id -> TeamMembership (one-to-many)
  - user_id -> JWTToken (one-to-many)
  - user_id -> AccessPolicy (one-to-many)
- **APIKey**: id, user_id, description, prefix, digest, date_created, last_used
  - user_id -> User (many-to-one)
- **JWTToken**: user_id, token, issued_at
  - user_id -> User (many-to-one)

## Contracts
- Contract `environments_api` [http] environments -> Portainer web UI (ENV-R01, ENV-R03, ENV-R09, ENV-R10)
  - idempotency: status reads are safe to retry; mutating calls are authorized per request (NF02)
- Contract `stack_deploy` [job] stacks -> environments (STK-R02, STK-R03, STK-R05, STK-R09)
  - idempotency: redeploy of the same stack content converges; deployment history keeps every transition (STK-R03)
  - on_failure: a failed deployment records Error with the failure message; the stack can be retried or rolled back (STK-R09, STK-R10)
- Contract `gitops_webhook` [http] Git providers -> stacks (STK-R04, STK-R07, STK-R08)
  - idempotency: the per-stack webhook URL triggers an idempotent redeploy of the current source revision
- Contract `edge_checkin` [http] edge agents -> edge (EDG-R08, EDG-R09, ENV-R09, ENV-R10)
  - idempotency: check-ins are periodic heartbeats; last_check_in_date and heartbeat tolerate missed intervals (ENV-R10)
- Contract `edge_job_run` [job] edge -> edge agents (EDG-R05, EDG-R06, EDG-R07)
  - idempotency: edge jobs carry a version; agents deduplicate already-applied versions
  - on_failure: per-endpoint failure is recorded in task logs; recurring jobs continue on their cron schedule (EDG-R06)
- Contract `registry_access` [http] registries -> environments (REG-R02, REG-R03, REG-R09)
  - idempotency: registry credentials are read-only references reused across pulls; secrets never appear in list responses (NF03)
- Contract `identity_provider` [http] users -> LDAP and OAuth IdP (USR-R02, USR-R03, USR-R04)
  - idempotency: login and group sync are repeatable; token_issue_at invalidates old sessions on password change (USR-R05)

---
Gate status: OK
