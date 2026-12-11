# Spec (generated; do not edit)

**GitOps continuous-delivery controller that keeps Kubernetes cluster state converged to manifests declared in git, with drift detection, health assessment, RBAC-scoped projects and notifications.**  (size L)

**Users:** admin: Cluster operator who installs and configures Argo CD itself, accounts, RBAC policies and repositories; operator: GitOps user who creates, syncs, rolls back and prunes Applications through UI, CLI or API; developer: Git author who writes Application, AppProject and ApplicationSet manifests in git without direct cluster access; viewer: Read-only user who can inspect applications, resource trees, logs and health status; ci_automation: CI/CD pipeline or bot that triggers syncs and manages applications via the API using tokens or JWTs

**Scope:** Application and AppProject CRD model: sources, destinations, sync policy, ignore differences and revision history; Sync engine: sync phases, waves, hooks, sync options, operation phases and resource-level results; Health and sync status computation per Kubernetes resource kind and aggregated to the Application; AppProject RBAC: source repo allowlists, destination constraints, resource whitelists/blacklists, roles and JWT tokens; ApplicationSet: generators, templating, rolling sync strategy and cascade deletion semantics; Repository credentials and secret references for private git sources; Notifications: triggers, templates and delivery services for sync and health events

**Out of scope:** argocd CLI command-by-command surface and UI component internals; Argo Rollouts, Argo Workflows and other Argo projects; Helm and Kustomize rendering engine internals beyond how Argo CD invokes them; E2E test fixtures and documentation site content; Storage backend implementation details (etcd watch/retry internals)

## applications (APP) - Application CR model: sources, destination, sync policy, automated sync triggers, retries, ignore differences and deletion semantics.
- **Application**: name, namespace, project, source, sources, destination, sync_policy, sync_windows, ignore_differences, revision_history_limit
- **ApplicationSource**: repo_url, path, target_revision, helm, kustomize, directory
- **ApplicationDestination**: server, namespace
- States Application: absent -> declared -> syncing -> synced | out_of_sync
- `APP-R01` An Application declares desired state through one source or a merged list of sources, each with repoURL, path, targetRevision and a renderer such as helm, kustomize, jsonnet or directory.
- `APP-R02` targetRevision resolves against the git repository to a commit, tag or branch; an unresolvable revision marks the source comparison as error and blocks sync.
- `APP-R03` Every Application must reference an existing AppProject, and the project's source repo and destination constraints are enforced on create and update.
- `APP-R04` spec.syncPolicy.automated.enabled true makes the controller sync automatically whenever git desired state differs from live state; nil automated means manual sync only.
- `APP-R05` automated.prune deletes cluster resources no longer present in git; automated.selfHeal reverts manual cluster edits back to git state.
- `APP-R06` automated.allowEmpty controls whether an application may sync when its rendered manifests are empty; without it empty manifests are rejected.
- `APP-R07` syncPolicy.retry configures limit, backoff duration, max duration and factor for retrying failed syncs; defaults are limit 5 with 5s base backoff doubling up to 3m.
- `APP-R08` An Application may declare syncOptions that tune each sync, such as Prune, Force, Replace, ServerSideApply, Validate and SkipDryRunOnMissingResource.
- `APP-R09` ignoreDifferences names resource fields (by group/kind/namespace/name/jsonPointers or managedFields) whose drift is not reported as OutOfSync.
- `APP-R10` Deleting an Application removes its managed cluster resources unless the PreserveResourcesOnDeletion annotation is set, in which case resources are orphaned.
- `APP-R11` status.operation records the current or last sync operation and status.history keeps up to revisionHistoryLimit past revisions for audit and rollback.
- `APP-R12` An Application sync compares desired manifests against live resources and marks the app Synced only when every tracked resource matches, otherwise OutOfSync.
- `APP-R13` spec.syncWindows and project sync windows restrict when automated syncs may run by schedule, timezone, kind allow/deny, application, namespace and cluster selectors.

**Stories:**
- `APP-UC01` [P1] Operator creates an Application pointing at a git path and lets automated sync keep it converged (APP-R01, APP-R03, APP-R04, APP-R05)
  - Given a git repo path with manifests, when the operator creates the Application in an allowed project, then the controller renders, applies and reports Synced
  - Given automated enabled, when someone edits a resource in the cluster, then selfHeal reverts it to the git state
- `APP-UC02` [P1] Operator reviews drift and triggers a manual sync with prune (APP-R08, APP-R12)
  - Given a resource deleted from git, when the operator syncs with Prune, then the live resource is removed and the app returns to Synced
- `APP-UC03` [P2] Operator rolls back to a previous revision (APP-R11)
  - Given revision history entries, when the operator requests rollback to revision N, then a new sync operation targets that revision

## sync-operations (SYN) - Sync execution model: phases PreSync/Sync/PostSync/SyncFail, waves, hooks, operation lifecycle, resource results and sync options semantics.
- **SyncOperation**: sync_result, operation_phase, started_at, finished_at, initiated_by, automated, retry_count
- **ResourceResult**: group, kind, namespace, name, status, message, hook_phase, sync_phase
- States SyncOperation: absent -> running -> succeeded | failed | error | terminating
- `SYN-R01` A sync operation runs in ordered phases PreSync, Sync, PostSync and, on failure, SyncFail; hooks attach to each phase via the argocd.argoproj.io/hook annotation.
- `SYN-R02` Resources are grouped into waves via the sync-wave annotation; a wave only starts after every resource in the previous wave succeeds.
- `SYN-R03` Hook types are PreSync, Sync, PostSync, Skip and SyncFail; a SyncFail hook runs only when the sync fails.
- `SYN-R04` Hook delete policies control when hook resources are removed: HookSucceeded, HookFailed and BeforeHookCreation.
- `SYN-R05` Operation phases are Running, Terminating, Failed, Error and Succeeded; terminating is set when an operator aborts an in-flight sync.
- `SYN-R06` Prune=true deletes cluster resources absent from git; without it extra live resources are left untouched and reported.
- `SYN-R07` Force=true deletes and recreates resources instead of applying; Replace=true uses replace-or-create semantics instead of server-side apply.
- `SYN-R08` ServerSideApply=true applies manifests server-side; ApplyOutOfSyncOnly=true skips resources already in sync.
- `SYN-R09` Each resource result records one of Synced, SyncFailed, Pruned or PruneSkipped with a message, and the operation phase aggregates them.
- `SYN-R10` A manual sync initiated while another operation runs is rejected until the running operation finishes or is terminated.
- `SYN-R11` Dry-run renders the diff without mutating the cluster and is the default preview before applying changes.
- `SYN-R12` SyncFail hooks and resource failures leave the operation in Failed; Error indicates an unexpected internal failure such as manifest generation errors.

**Stories:**
- `SYN-UC01` [P1] Operator runs a sync and watches waves and hooks execute in order (SYN-R01, SYN-R02, SYN-R03)
  - Given resources with sync-wave 0 and 1, when sync runs, then wave 1 applies only after wave 0 fully succeeds
  - Given a PostSync hook, when the sync phase completes, then the hook runs and its result is recorded
- `SYN-UC02` [P1] Sync fails and the SyncFail hook plus retry policy kick in (SYN-R03, SYN-R05, SYN-R09)
  - Given a resource that fails to apply, when the sync fails, then the operation is Failed, SyncFail hooks run and per-resource results show SyncFailed
- `SYN-UC03` [P2] Operator terminates a stuck sync (SYN-R05, SYN-R10)
  - Given a running operation, when the operator terminates it, then the phase becomes Terminating and eventually Failed with partial results kept

## health-status (HLT) - Health assessment of Kubernetes resources per kind, resource tree computation and aggregated application health and sync status.
- **HealthStatus**: status, message, last_transition_time
- **ResourceNode**: group, kind, namespace, name, health, sync_status, children
- **ResourceTree**: nodes, nodes_count
- States ResourceNode: absent -> healthy | progressing | degraded | missing | unknown | suspended
- `HLT-R01` Every managed resource is health-checked by a kind-specific checker that derives status from live Kubernetes state, such as Pod phases, Deployment replicas and Job completion.
- `HLT-R02` Resource health statuses are Healthy, Progressing, Suspended, Degraded, Missing and Unknown; Missing applies when the resource is expected but absent from the cluster.
- `HLT-R03` The Application health is the worst health among its tracked resources, so one Degraded resource degrades the whole app.
- `HLT-R04` Application sync status is Synced only when live state matches desired manifests, OutOfSync on detected drift and Unknown when comparison cannot be reliably determined.
- `HLT-R05` Managed resources are discovered by tracking the app.kubernetes.io/instance label and instance annotation applied during sync, building the resource tree.
- `HLT-R06` Pods of kind Job that complete successfully are Healthy; running pods with restartPolicy Never or OnFailure may be treated as long-running when ignore-restart-policy is set.
- `HLT-R07` A resource whose health cannot be evaluated falls back to Healthy-by-default unless a custom health check via resource customization overrides it.
- `HLT-R08` ignoreDifferences on an Application suppresses drift reporting for the matched fields without affecting health assessment.
- `HLT-R09` The resource tree groups resources hierarchically (namespaces containing workloads and their pods) for the UI and API consumers.
- `HLT-R10` Health is recomputed on each reconciliation and on watch events from the target cluster, so app health reflects near-real-time cluster state.

**Stories:**
- `HLT-UC01` [P1] Viewer opens an application and sees per-resource health and sync status (HLT-R03, HLT-R04, HLT-R09)
  - Given one Deployment Progressing and rest Healthy, when the app health aggregates, then the app shows Progressing
  - Given a resource edited outside git, when drift is detected, then the resource node shows OutOfSync
- `HLT-UC02` [P2] Operator customizes health checks for a CRD (HLT-R01, HLT-R07)
  - Given a custom resource with a configured health lua check, when its status field matches, then the resource reports the custom health status

## app-projects (PRJ) - AppProject authorization boundary: source repo allowlists, destination constraints, cluster and namespace resource whitelists/blacklists, roles and JWT tokens.
- **AppProject**: name, description, source_repos, destinations, cluster_resource_whitelist, cluster_resource_blacklist, namespace_resource_whitelist, namespace_resource_blacklist, roles, sync_windows
- **ProjectRole**: name, description, policies, groups, jwt_tokens
- States AppProject: absent -> active -> deleting
- `PRJ-R01` An AppProject groups Applications under one authorization boundary and is referenced by name in every member Application.
- `PRJ-R02` spec.sourceRepos whitelists which git repositories member Applications may use; a repo not matching any entry is rejected.
- `PRJ-R03` spec.destinations whitelists target cluster server and namespace pairs; an Application targeting anything outside is rejected.
- `PRJ-R04` Cluster-scoped resources are controlled by clusterResourceWhitelist and clusterResourceBlacklist entries of group/kind.
- `PRJ-R05` Namespace-scoped resources are controlled by namespaceResourceWhitelist and namespaceResourceBlacklist entries of group/kind.
- `PRJ-R06` Roles defined in a project combine RBAC policy strings, OIDC/SSO group claims and issued JWT tokens for automation access.
- `PRJ-R07` A project role's policies extend or restrict the user's global RBAC policies when acting on that project's applications.
- `PRJ-R08` JWT tokens issued for a role are stored in the project status, can be listed and revoked, and authenticate automation as that role.
- `PRJ-R09` Project syncWindows define allow or deny windows by cron schedule, timezone, duration and selectors for applications, namespaces and clusters, optionally permitting manual syncs.
- `PRJ-R10` A deny window blocks automated and manual syncs during its schedule unless manualSync is true or the app overrides; an allow window blocks everything outside it.
- `PRJ-R11` Deleting a project is rejected while Applications still reference it; all member Applications must be removed or reassigned first.

**Stories:**
- `PRJ-UC01` [P1] Admin creates a project that only allows one repo and one namespace (PRJ-R01, PRJ-R02, PRJ-R03)
  - Given a project allowing repo git@example.com/org/apps and namespace team-a, when an Application targets another repo, then creation is rejected
- `PRJ-UC02` [P2] CI pipeline authenticates with a project role JWT (PRJ-R06, PRJ-R08)
  - Given a JWT issued for role ci in the project, when the pipeline calls the API with it, then actions are authorized as that role scoped to the project
- `PRJ-UC03` [P2] Admin restricts syncs to a maintenance window (PRJ-R09, PRJ-R10)
  - Given a deny window on weekends, when an automated sync triggers Saturday, then it is deferred until the window ends

## applicationsets (ASET) - ApplicationSet controller: parameter generators, application templating, progressive rolling sync strategy and cascade deletion semantics.
- **ApplicationSet**: name, namespace, go_template, generators, template, template_patch, strategy, sync_policy, preserved_fields
- **ApplicationSetGenerator**: list, git, cluster, scm_provider, pull_request, matrix, merge
- **RollingSyncStrategy**: steps, max_wave, deletion_order
- States ApplicationSet: absent -> reconciling -> ready | degraded
- `ASET-R01` An ApplicationSet combines one or more generators that produce parameter sets and a template that renders one Application per parameter combination.
- `ASET-R02` Supported generator types include list, git, cluster, scmProvider, pullRequest, matrix and merge, and matrix/merge compose other generators.
- `ASET-R03` Generated Applications are named and namespaced from the template, typically using {{.name}} parameters from the generator output.
- `ASET-R04` The ApplicationSet controller owns generated Applications via owner references, so deleting the set cascades to children unless syncPolicy.preventApplicationDeletion or preserveResourcesOnDeletion applies.
- `ASET-R05` strategy.rollingSync.steps apply generated applications progressively, for example syncing one application at a time until all reach a healthy state.
- `ASET-R06` deletionOrder controls whether generated applications are deleted all at once or in reverse rollout order when the set is removed.
- `ASET-R07` templatePatch applies a JSON merge patch over the rendered template for selective overrides without duplicating the whole template.
- `ASET-R08` preservedFields protects listed annotations and labels on generated Applications from being overwritten by template changes.
- `ASET-R09` ignoreApplicationDifferences lets the controller ignore selected differences when deciding whether to update a generated Application.
- `ASET-R10` ApplicationSet syncPolicy can preserve resources on deletion and skip cascading syncs so generated apps sync independently of the set.
- `ASET-R11` When generator parameters change, the controller updates the affected Applications in place, preserving their sync state and operation history.

**Stories:**
- `ASET-UC01` [P1] Operator generates one Application per cluster from the cluster generator (ASET-R01, ASET-R02, ASET-R03)
  - Given a cluster generator listing three clusters, when the set reconciles, then three Applications exist each targeting its cluster
- `ASET-UC02` [P2] Operator rolls out generated apps progressively (ASET-R05)
  - Given rollingSync steps of one app at a time, when parameters change, then apps update sequentially and a failure pauses the rollout
- `ASET-UC03` [P2] Operator deletes the set and chooses cascade behavior (ASET-R04, ASET-R06)
  - Given the set deleted with default policy, when reconciliation runs, then generated Applications and their managed resources are removed

## repositories (REP) - Git repository credential model: credential types, secret references, TLS options and how applications resolve credentials per source.
- **RepoSecret**: url, type, username, password, ssh_private_key, tls_client_cert_data, tls_client_cert_key, github_app_id, github_app_installation_id, github_app_private_key, azure_devops, labels
- **RepoServer**: server, type, username, password, tls_client_cert_data, enable_oci
- States RepoSecret: absent -> configured -> verified -> revoked
- `REP-R01` Repository credentials are stored in Kubernetes Secrets labeled argocd.argoproj.io/secret-type=repository and matched to a repo URL.
- `REP-R02` Credential types include https basic auth, ssh private key, bearer token, GitHub App and Azure DevOps service principal.
- `REP-R03` An Application source may embed credentials inline or reference a secret via repo credentials selectors; explicit source credentials take precedence over secret lookup.
- `REP-R04` TLS client certificate data and key can be supplied per repository for mutual TLS authentication to private git servers.
- `REP-R05` SSH credentials use the private key field; the known hosts / CA configuration is controlled globally via argocd-ssh-known-hosts-cm.
- `REP-R06` GitHub App credentials authenticate via app ID, installation ID and private key, with optional enterprise base URL.
- `REP-R07` A repository connection can be tested from the UI or API before an Application depends on it, surfacing auth and reachability errors early.
- `REP-R08` Credentials are resolved at manifest-fetch time and cached; rotating the secret requires invalidating the repo cache to take effect.
- `REP-R09` Insecure TLS to a repo server is opt-in via the insecure flag and is never the default.
- `REP-R10` Public repositories need no credentials; anonymous clone is attempted when no matching secret exists.

**Stories:**
- `REP-UC01` [P1] Admin registers a private git repo credential (REP-R01, REP-R02)
  - Given a Secret of type repository for https://git.example.com/org, when an Application uses that repoURL, then manifests are fetched with the stored credentials
- `REP-UC02` [P2] Admin switches a repo to GitHub App auth (REP-R06)
  - Given GitHub App credentials configured, when the repo is accessed, then an installation token is minted and used for clone operations

## notifications (NOT) - Notification controller: catalog triggers for sync and health events, Go-template message rendering and delivery through configured services.
- **NotificationService**: name, type, recipients, secret
- **NotificationTrigger**: name, condition, template, enabled
- **NotificationTemplate**: name, body, subject, go_template
- **NotificationPolicy**: trigger, service, when, subscriptions
- States NotificationTrigger: disabled -> enabled -> firing
- `NOT-R01` Built-in triggers include on-sync-succeeded, on-sync-failed, on-sync-running, on-health-degraded, on-health-restored, on-created, on-deleted and on-sync-status-unknown.
- `NOT-R02` A trigger fires when its condition, expressed as a Go template over application, operation and health data, evaluates to true.
- `NOT-R03` Message bodies and subjects are Go templates that can reference application name, namespace, project, sync status, revision and health.
- `NOT-R04` Notifications are delivered through services such as slack, email, webhook, pagerduty, opsgenie, telegram, discord, googlechat, msteams and mattermost.
- `NOT-R05` Subscription lists per trigger control which users or services receive each notification, configured via argocd-notifications-cm.
- `NOT-R06` A service's credentials live in a Kubernetes Secret referenced by the service definition and are never stored in ConfigMaps.
- `NOT-R07` Failed deliveries are retried with backoff and failures are logged; there is no dead-letter queue in the core controller.
- `NOT-R08` Custom triggers and templates can be added by editing the notification ConfigMap, extending the built-in catalog.
- `NOT-R09` Notifications respect trigger enablement flags so noisy events like on-sync-running can be turned off per deployment.
- `NOT-R10` The notification controller watches Application changes independently of the app controller, so notifications do not block reconciliation.

**Stories:**
- `NOT-UC01` [P1] Admin wires sync-failed alerts to Slack (NOT-R01, NOT-R04, NOT-R05)
  - Given a slack service and an on-sync-failed subscription, when an app sync fails, then a Slack message with app name and revision is posted
- `NOT-UC02` [P2] Admin adds a custom template for health degradation (NOT-R02, NOT-R03, NOT-R08)
  - Given a custom template referencing .app.status.health.status, when an app degrades, then the rendered message includes the health status

## Non-functional
- `NF01` The controller reconciles thousands of Applications and cluster resources with per-resource worker parallelism and bounded workqueue retries.
- `NF02` A sync operation is recorded as a single revision with per-resource results; a failed sync marks the operation Failed while keeping partial results visible.
- `NF03` Secrets for repository credentials are resolved from Kubernetes Secrets and never embedded in the Application spec or logs.
- `NF04` The API server serves REST plus gRPC/CLI endpoints with token or SSO-backed authentication and Casbin-evaluated RBAC policies.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream argoproj/argo-cd at commit 98e352c2a187a808a25eafd58cbf4b0156477494 on branch master.
- `A02` Coverage focuses on the core controller, gitops-engine sync/health logic, AppProject authorization, ApplicationSet, repository credentials and notifications; UI and CLI internals are out of scope.
- `A03` Argo CD stores Application/AppProject/ApplicationSet state as Kubernetes CRDs; repository credentials live in Kubernetes Secrets referenced by label selectors.

## Constraints
- **team**: argoproj upstream community (CNCF sandbox project)
- **deadline**: na: continuously developed upstream project on master
- **budget_monthly**: na: open-source project without an infrastructure budget
- **infra_allowed**: ['kubernetes_cluster', 'kubernetes_crds', 'kubernetes_secrets', 'git_repositories', 'oidc_sso_dex', 'webhook_notifications', 'redis_optional_ha_cache']
- **infra_forbidden**: ['non_kubernetes_target_cluster', 'embedded_database']

## Technical plan
- **language**: Go (single module github.com/argoproj/argo-cd/v3)
- **api**: argocd-server REST plus gRPC/CLI with Dex OIDC/SSO and Casbin RBAC (NF04)
- **controllers**: application-controller, applicationset-controller, notification-controller as separate binaries
- **supporting**: repo-server (manifest generation: Helm/Kustomize/diff), commit-server, cmp-server, dex
- **storage**: Kubernetes CRDs for Application/AppProject/ApplicationSet; Secrets for repo credentials (NF03)
- **cache**: optional Redis for HA api-server caching (constraints.infra_allowed)
- **notifications**: ConfigMap-driven triggers/templates delivered to external services
- `D01` Kubernetes-native deployment: Argo CD itself runs on the target cluster model and manages state through CRDs and Secrets (constraints.infra_allowed).
  - because: The product's purpose is converging cluster state; CRDs give it native lifecycle, RBAC and watch semantics (NF01).
  - rejected: A standalone agent per cluster or a non-Kubernetes control plane.
  - accepted_loss: Requires a Kubernetes cluster to run Argo CD itself; cannot manage bare hosts.
  - revisit_when: A supported non-Kubernetes target becomes a product requirement.
- `D02` Desired state is declared in git and resolved to a commit via targetRevision (APP-R02).
  - because: Git is the auditable source of truth; every sync is reproducible from a revision.
  - rejected: Storing manifests in Argo CD's own database as primary state.
  - accepted_loss: Git becomes a hard runtime dependency for manifest rendering.
  - revisit_when: Artifact-registry-only sources (no git) become dominant.
- `D03` Health and sync status are derived live from the target cluster by kind-specific checkers, not cached declarations (HLT-R01, HLT-R10).
  - because: Cluster truth changes outside git; only live evaluation detects drift and degraded resources.
  - rejected: Trusting last-applied status stored in the Application CR.
  - accepted_loss: Continuous watch/reconcile load on the API server and target clusters.
  - revisit_when: Cluster count makes per-resource watching too expensive.
- `D04` Repository credentials live in Kubernetes Secrets resolved at manifest-fetch time, never inline in logs (NF03).
  - because: Secrets are the native Kubernetes credential store with RBAC and rotation support.
  - rejected: A separate credential vault inside Argo CD.
  - accepted_loss: Credential rotation requires cache invalidation steps (REP-R08).
  - revisit_when: External secret managers need first-class integration.

## Data model
- **Application**: name, namespace, project, source, sources, destination, sync_policy, sync_windows, ignore_differences, revision_history_limit
  - project -> AppProject (many-to-one)
  - sources -> ApplicationSource (one-to-many)
  - destination -> ApplicationDestination (one-to-one)
  - operation -> SyncOperation (one-to-many)
  - status -> HealthStatus (one-to-one)
  - template -> ApplicationSet (many-to-one)
- **ApplicationSource**: repo_url, path, target_revision, helm, kustomize, directory
  - sources -> Application (many-to-one)
  - repo_url -> RepoSecret (many-to-one)
- **ApplicationDestination**: server, namespace
  - destination -> Application (one-to-one)
  - server -> AppProject (many-to-one)
- **SyncOperation**: sync_result, operation_phase, started_at, finished_at, initiated_by, automated, retry_count
  - initiated_by -> Application (many-to-one)
  - sync_result -> ResourceResult (one-to-many)
- **ResourceResult**: group, kind, namespace, name, status, message, hook_phase, sync_phase
  - sync_phase -> SyncOperation (many-to-one)
  - name -> ResourceNode (one-to-one)
- **HealthStatus**: status, message, last_transition_time
  - status -> ResourceNode (one-to-many)
- **ResourceNode**: group, kind, namespace, name, health, sync_status, children
  - children -> ResourceNode (many-to-many)
  - health -> HealthStatus (many-to-one)
- **ResourceTree**: nodes, nodes_count
  - nodes -> ResourceNode (one-to-many)
- **AppProject**: name, description, source_repos, destinations, cluster_resource_whitelist, cluster_resource_blacklist, namespace_resource_whitelist, namespace_resource_blacklist, roles, sync_windows
  - project -> Application (one-to-many)
  - roles -> ProjectRole (one-to-many)
- **ProjectRole**: name, description, policies, groups, jwt_tokens
  - policies -> AppProject (many-to-one)
- **ApplicationSet**: name, namespace, go_template, generators, template, template_patch, strategy, sync_policy, preserved_fields
  - template -> Application (one-to-many)
  - generators -> ApplicationSetGenerator (one-to-many)
  - strategy -> RollingSyncStrategy (one-to-one)
- **ApplicationSetGenerator**: list, git, cluster, scm_provider, pull_request, matrix, merge
  - generators -> ApplicationSet (many-to-one)
- **RollingSyncStrategy**: steps, max_wave, deletion_order
  - strategy -> ApplicationSet (one-to-one)
- **RepoSecret**: url, type, username, password, ssh_private_key, tls_client_cert_data, tls_client_cert_key, github_app_id, github_app_installation_id, github_app_private_key, azure_devops, labels
  - url -> ApplicationSource (one-to-many)
- **RepoServer**: server, type, username, password, tls_client_cert_data, enable_oci
  - server -> RepoSecret (one-to-one)
- **NotificationService**: name, type, recipients, secret
  - name -> NotificationPolicy (one-to-many)
  - name -> NotificationTemplate (one-to-many)
- **NotificationTrigger**: name, condition, template, enabled
  - name -> NotificationPolicy (one-to-many)
  - template -> NotificationTemplate (one-to-one)
- **NotificationTemplate**: name, body, subject, go_template
  - template -> NotificationTrigger (many-to-one)
- **NotificationPolicy**: trigger, service, when, subscriptions
  - trigger -> NotificationTrigger (many-to-one)
  - service -> NotificationService (many-to-one)

## Contracts
- Contract `git_sync` [job] applications -> target Kubernetes clusters (managed workloads) (APP-R04, APP-R05, APP-R07, APP-R12, SYN-R01, SYN-R05, SYN-R09, SYN-R11, SYN-R12)
  - idempotency: Sync compares desired manifests against live state; dry-run previews before applying; retry uses bounded backoff (APP-R07, SYN-R11).
  - on_failure: Failed syncs record per-resource results and mark the operation Failed; SyncFail hooks run; retry_count increments per APP-R07 (SYN-R05, SYN-R12).
- Contract `manifest_render` [job] repositories -> applications (APP-R01, APP-R02, REP-R02, REP-R07, REP-R08, REP-R10)
  - idempotency: Repo credentials resolve once at fetch time and are cached; identical revisions render identically (REP-R08).
  - on_failure: Unresolvable targetRevision fails the sync before any cluster mutation (APP-R02); credential errors surface in repo connection test (REP-R07).
- Contract `health_evaluation` [event] health-status -> applications -> notifications (HLT-R01, HLT-R02, HLT-R03, HLT-R04, HLT-R05, HLT-R08, HLT-R10)
  - idempotency: Health is recomputed on reconciliation and watch events; the app health is the worst resource health (HLT-R03, HLT-R10).
  - on_failure: Resources that cannot be evaluated fall back to Healthy-by-default unless a custom health check says otherwise (HLT-R07).
- Contract `project_rbac` [http] app-projects -> applications (PRJ-R01, PRJ-R02, PRJ-R03, PRJ-R04, PRJ-R05, PRJ-R06, PRJ-R08, PRJ-R11)
  - idempotency: Project source/destination whitelists reject out-of-scope Applications; project cannot be deleted while members exist (PRJ-R02, PRJ-R03, PRJ-R11).
- Contract `applicationset_generation` [event] applicationsets -> applications (ASET-R01, ASET-R02, ASET-R04, ASET-R05, ASET-R07, ASET-R10, ASET-R11)
  - idempotency: Generated Applications are owned by owner references; parameter changes update Applications in place preserving fields (ASET-R04, ASET-R08, ASET-R11).
  - on_failure: Deleting the ApplicationSet cascades to generated Applications unless syncPolicy preserves resources (ASET-R04, ASET-R10).
- Contract `notification_delivery` [event] notifications -> notification channels (Slack, email, webhook, PagerDuty, Opsgenie) (NOT-R01, NOT-R02, NOT-R03, NOT-R04, NOT-R05, NOT-R07, NOT-R10)
  - idempotency: Triggers fire on condition match; enabled flags suppress noisy events; templates render per subscription (NOT-R02, NOT-R05, NOT-R09).
  - on_failure: Failed deliveries retry with backoff and are logged; there is intentionally no dead-letter queue (NOT-R07).
- Contract `repo_credential` [http] repositories -> applications (REP-R01, REP-R02, REP-R04, REP-R06, REP-R08, REP-R09)
  - idempotency: Credentials are stored in Kubernetes Secrets and resolved per fetch; rotation requires cache invalidation (REP-R01, REP-R08).

---
Gate status: OK
