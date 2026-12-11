# Spec (generated; do not edit)

**Kubernetes management platform that provisions and registers downstream clusters, organizes workloads into projects with RBAC, manages Helm apps and cluster operations from a single control plane.**  (size L)

**Users:** global_admin: Person with global permissions managing clusters, users, auth providers and global roles; cluster_owner: User owning a downstream cluster who manages its projects, members and workloads; cluster_member: User with member-level access to a cluster and its projects; project_member: User deploying workloads inside a specific project's namespaces; end_user: Person authenticating via configured providers (local, OIDC, LDAP, SAML, etc.)

**Scope:** provisioning.cattle.io clusters with machine pools, credentials, agent customization and readiness status; management cluster objects for downstream registration, drivers and kubeconfig token issuance; projects with backing namespaces, quotas, members and the system project; global roles/bindings, role templates, project and cluster role template bindings propagated downstream; users, principals, tokens with TTL policies, auth providers, sessions and inactive-user retention; Helm app releases, cluster chart repositories with index caching, operation pods and UI plugins; etcd snapshot, certificate rotation and encryption key rotation operations with pause/cancel/TTL

**Out of scope:** Rancher UI frontend code (dashboard is a separate app; only UIPlugin extension points are covered); Fleet continuous-delivery internals (bundles, gitrepos) — covered only via workspace references; K3s/RKE2/Kubernetes upstream behavior; Rancher only manages them declaratively; Norman legacy API compatibility layer details; spec describes the CRD/wrangler model; Cloud provider credential handling inside builders; only secret references are covered; Elemental/Harvester node-image specifics

## clusters (RCH) - Cluster lifecycle — provisioning clusters (RKE2/K3s/CAPI) with machine pools, downstream cluster registration, drivers and kubeconfig tokens.
- **Cluster**: name, namespace, spec, status
- **MachinePool**: name, etcdRole, controlPlaneRole, workerRole, autoscaling
- **KontainerDriver**: name, url, whitelistDomains
- **ManagementCluster**: displayName, kubeConfig, driver, apiEndpoint, serviceAccountToken
- `RCH-R01` Provisioning clusters are namespaced CRDs in the management cluster; spec holds cloudCredentialSecretName, kubernetesVersion and rkeConfig.
- `RCH-R02` cloudCredentialSecretName references a Secret in 'namespace:name' format used to authenticate to the cloud provider.
- `RCH-R03` rkeConfig embeds the rke.cattle.io ClusterConfiguration plus etcd snapshot create/restore, certificate rotation, encryption key rotation and machinePools.
- `RCH-R04` machinePools is a name-keyed list capped at 1000 entries; machinePoolDefaults applies to every pool unless overridden.
- `RCH-R05` Machine pools declare etcdRole, controlPlaneRole and workerRole; autoscaling requires both min and max size, min greater than 0 for control-plane/etcd roles, and min <= max.
- `RCH-R06` status.ready reports the last observed readiness; status.observedGeneration tracks which spec generation was applied.
- `RCH-R07` status.clusterName links the provisioning cluster to its management.cattle.io cluster object; status.clientSecretName names the kubeconfig secret '<cluster>-kubeconfig'.
- `RCH-R08` Downstream clusters register via management Cluster objects carrying kubeConfig (write-only password), driver, provider and apiEndpoint.
- `RCH-R09` Clusters marked internal are system-managed and cannot be created or updated through the API.
- `RCH-R10` KontainerDriver resources describe cloud providers (URL, whitelisted domains) used by provisioning.
- `RCH-R11` Downloading a kubeconfig creates a dedicated token whose TTL defaults to 30 days and is clamped to the 90-day kubeconfig maximum.
- `RCH-R12` Agent customization fields configure the cluster-agent, fleet-agent and webhook deployments per cluster; agentEnvVars set environment on them.

**Stories:**
- `RCH-UC01` [P1] Admin provisions a new downstream cluster (RCH-R01, RCH-R02, RCH-R03, RCH-R07)
  - Given a provisioning Cluster with cloudCredentialSecretName 'cattle-system:aws-creds', when the controller reconciles, then machines are provisioned per rkeConfig
  - Given a provisioning cluster, when it becomes ready, then status.ready is true and status.clientSecretName points to the kubeconfig secret
- `RCH-UC02` [P1] Admin downloads a cluster kubeconfig (RCH-R07, RCH-R11)
  - Given a ready cluster, when the admin requests a kubeconfig, then a token with the default 30-day TTL is created and embedded
- `RCH-UC03` [P2] Admin configures machine pools with autoscaling (RCH-R04, RCH-R05)
  - Given a pool with controlPlaneRole and autoscalingMinSize=0, when the object is validated, then it is rejected
  - Given autoscalingMinSize=2 and autoscalingMaxSize=1, when validated, then it is rejected

## projects (PRJ) - Projects — namespace-like grouping of workloads per cluster with quotas, backing namespace, members and system project.
- **Project**: displayName, description, clusterName, resourceQuota, namespaceDefaultResourceQuota, containerDefaultResourceLimit, status
- **ProjectMember**: userPrincipalName, roleTemplateName
- **Namespace**: projectId annotation
- `PRJ-R01` A Project is a namespaced management.cattle.io object; spec.displayName and spec.clusterName are required and clusterName is immutable.
- `PRJ-R02` Project resources live in a backing namespace in the local cluster; status.backingNamespace records it and defaults to the project name.
- `PRJ-R03` Members are bound through ProjectRoleTemplateBinding objects referencing project-scoped role templates.
- `PRJ-R04` resourceQuota and namespaceDefaultResourceQuota must be provided together; containerDefaultResourceLimit is optional.
- `PRJ-R05` The system project is identified by label 'authz.management.cattle.io/system-project=true' and holds cluster-scoped resources.
- `PRJ-R06` Namespaces belonging to a project carry the 'field.cattle.io/projectId' annotation linking them back.
- `PRJ-R07` Project status conditions report type, status (True/False/Unknown), lastUpdateTime and transition metadata.
- `PRJ-R08` Downstream project namespaces are created per project and inherit the project's resource quotas.
- `PRJ-R09` Projects are per-cluster; the same project name may exist independently on different clusters.
- `PRJ-R10` Creating a project can auto-bind the creator via role templates flagged projectCreatorDefault.

**Stories:**
- `PRJ-UC01` [P1] Admin creates a project on a cluster (PRJ-R01, PRJ-R02, PRJ-R09)
  - Given cluster 'c-abc', when a Project 'team-a' is created, then it is namespaced to that cluster with a backing namespace
  - Given a project on cluster A, when the same name is created on cluster B, then it is an independent object
- `PRJ-UC02` [P1] Admin assigns project members roles (PRJ-R03, PRJ-R10)
  - Given project 'team-a', when a PRTB binds user 'u-1' to role 'project-member', then u-1 can deploy into project namespaces
- `PRJ-UC03` [P2] Admin sets project resource quotas (PRJ-R04, PRJ-R08)
  - Given resourceQuota without namespaceDefaultResourceQuota, when the project is validated, then it is rejected
  - Given both quotas set, when namespaces are created in the project, then they inherit the defaults

## rbac (RBA) - Authorization model — global roles and bindings, role templates with inheritance and contexts, project/cluster role template bindings propagated to downstream RBAC.
- **GlobalRole**: rules, fleetWorkspacePermission
- **GlobalRoleBinding**: userName, groupPrincipalName, userPrincipalName, globalRoleName
- **RoleTemplate**: displayName, rules, clusterScopedRules, context, builtin, external, hidden, locked, roleTemplateNames, creator defaults
- **ProjectRoleTemplateBinding**: projectName, userPrincipalName, roleTemplateName
- **ClusterRoleTemplateBinding**: clusterName, userPrincipalName, roleTemplateName
- `RBA-R01` GlobalRole defines cluster-scoped permission rules including fleet workspace permissions; it is a cluster-scoped object.
- `RBA-R02` GlobalRoleBinding binds a user, group or principal to a GlobalRole; the subject and role fields are immutable after creation.
- `RBA-R03` RoleTemplate holds Kubernetes PolicyRules; its context is 'project', 'cluster' or empty.
- `RBA-R04` clusterScopedRules on a project-context RoleTemplate grant cluster-wide rules in addition to project-namespace rules.
- `RBA-R05` RoleTemplates flagged builtin were created by Rancher and are immutable.
- `RBA-R06` External RoleTemplates (cluster context) take rules from a same-named ClusterRole; externalRules apply when no ClusterRole exists.
- `RBA-R07` hidden RoleTemplates are not shown in the UI; locked RoleTemplates reject new bindings.
- `RBA-R08` RoleTemplates inherit all rules from roleTemplateNames; referenced templates must already exist.
- `RBA-R09` clusterCreatorDefault and projectCreatorDefault RoleTemplates auto-bind users who create clusters or projects.
- `RBA-R10` ProjectRoleTemplateBindings create RBAC in the project's backing namespace; ClusterRoleTemplateBindings apply cluster-wide.
- `RBA-R11` Binding status tracks separate conditions for RBAC created in the local cluster and in the downstream cluster, summarized as Complete or Error.
- `RBA-R12` Permission inheritance flows downward: global roles apply cluster-wide, cluster roles apply to projects, project roles apply to namespaces.

**Stories:**
- `RBA-UC01` [P1] Admin grants a user cluster-owner access (RBA-R01, RBA-R02, RBA-R10)
  - Given user 'u-1', when a GlobalRoleBinding links u-1 to 'cluster-owner', then u-1 gets cluster-wide permissions
  - Given a CRTB binding u-1 to 'cluster-member' on cluster c-1, when it is created, then the binding propagates RBAC to c-1
- `RBA-UC02` [P1] Admin defines a custom project role (RBA-R03, RBA-R08, RBA-R04)
  - Given RoleTemplate 'pod-reader' inheriting 'view' plus extra rules, when bound via PRTB, then members get those rules in project namespaces
- `RBA-UC03` [P2] Admin inspects binding propagation status (RBA-R11)
  - Given a binding whose downstream RBAC failed, when status is read, then remote conditions show Error with the reason

## auth (AUT) - Identity and access — users, principals, tokens with TTL policies, external auth providers, sessions and inactive-user retention.
- **User**: username, displayName, principalIds, enabled, mustChangePassword, password
- **Principal**: provider, externalId, displayName
- **Token**: name, userPrincipal, groupPrincipals, userId, ttl, expiresAt, expired, enabled, isDerived, lastUsedAt
- **ClusterUserAttribute**: groups, lastRefresh, needsRefresh, enabled
- States Token: active -> expired | disabled
- `AUT-R01` User requires username and principalIds; enabled defaults to true and password is write-only and immutable.
- `AUT-R02` Principals abstract identities across providers via provider plus externalId.
- `AUT-R03` A token's secret value has the form '<name>:<key>' and is returned only at creation; the stored key is hashed.
- `AUT-R04` Token secrets are stored in the cattle-system namespace as Secrets suffixed '-secret'.
- `AUT-R05` auth-token-max-ttl-minutes defaults to 129600 (90 days) and caps token lifetime.
- `AUT-R06` Kubeconfig tokens default to 43200 minutes (30 days) and are clamped to kubeconfig-max-token-ttl-minutes (90 days); a negative TTL means never expires.
- `AUT-R07` Tokens carry expired, expiresAt, lastUsedAt, activityLastSeenAt, isDerived and enabled fields; expired or disabled tokens are rejected.
- `AUT-R08` Supported auth providers include local, oidc variants (generic, keycloak), ldap, active directory, azure, cognito, github, githubapp, googleoauth, saml and scim.
- `AUT-R09` ClusterUserAttribute tracks per-cluster group membership, lastRefresh, needsRefresh and enabled state for each user.
- `AUT-R10` Password changes require the current password plus the new password; mustChangePassword flags force rotation.
- `AUT-R11` Inactive users are disabled or deleted after configurable durations; per-user disableAfter/deleteAfter attributes override the global settings.
- `AUT-R12` Kubeconfig downloads mint a randomized token per request rather than reusing the user's session token.

**Stories:**
- `AUT-UC01` [P1] User logs in via an auth provider (AUT-R02, AUT-R08, AUT-R09)
  - Given an OIDC provider configured, when a user authenticates, then a principal and token are issued with group memberships synced
  - Given synced group membership, when it changes upstream, then needsRefresh triggers a ClusterUserAttribute refresh
- `AUT-UC02` [P1] Admin creates an API token (AUT-R03, AUT-R04, AUT-R05, AUT-R07)
  - Given admin creates a token for user u-1, when created, then the 'name:key' value is shown once and stored hashed in cattle-system
  - Given a token near its TTL, when it passes expiry, then expired is true and requests are rejected
- `AUT-UC03` [P2] User changes password (AUT-R01, AUT-R10)
  - Given mustChangePassword is set, when the user changes password with correct current password, then the flag clears
  - Given a wrong current password, when change is attempted, then it is rejected
- `AUT-UC04` [P3] System retires inactive users (AUT-R11)
  - Given disable-inactive-user-after configured, when a user exceeds it, then the user is disabled; delete-inactive-user-after removes them later

## apps (APP) - Application catalog — Helm chart repositories (ClusterRepo) with index caching, App releases with values overrides, helm operation pods and UI plugins.
- **App**: name, releaseName, chart, values, version, namespace, helmVersion, resources
- **ClusterRepo**: url, gitRepo, gitBranch, refreshInterval, clientSecret, caBundle, enabled, forceUpdate
- **HelmOperation**: action, chart, version, releaseName, namespace, command, podName
- **UIPlugin**: entries, tabs
- `APP-R01` An App represents a Helm release; spec.name, chart metadata, values overrides, integer version, namespace and helmVersion describe it.
- `APP-R02` spec.values override the chart's default values; spec.resources lists the rendered Kubernetes objects.
- `APP-R03` App status.summary reports state, transitioning and error; observedGeneration tracks the applied spec.
- `APP-R04` Chart metadata follows Helm Chart.yaml semantics: semver version, kubeVersion constraint, type application|library and a deprecated flag.
- `APP-R05` ClusterRepo is cluster-scoped and supports HTTP(S)/OCI URLs or a gitRepo+gitBranch source.
- `APP-R06` refreshInterval defaults to 1 hour; a negative value disables periodic index updates entirely.
- `APP-R07` The repo index is cached in a ConfigMap recorded in status (indexConfigMapName/Namespace/ResourceVersion) with downloadTime and source commit.
- `APP-R08` Repo status conditions are Downloaded, FollowerDownloaded and OCIDownloaded; 429 responses trigger exponential backoff retries tracked in status.
- `APP-R09` clientSecret must be a kubernetes.io/basic-auth, tls or ssh-auth secret matching the repo kind (basic-auth only for OCI).
- `APP-R10` forceUpdate requests an index refresh; enabled=false stops repo updates and new change pickup.
- `APP-R11` Helm install/upgrade/uninstall run as Operation pods inside the target cluster carrying action, chart, version, release, namespace and command.
- `APP-R12` Operations support tolerations and automaticCPTolerations so they schedule correctly on downstream clusters.
- `APP-R13` UIPlugin resources (namespaced) let extensions inject UI entries and tabs into the Rancher interface.

**Stories:**
- `APP-UC01` [P1] Member installs a chart from the catalog (APP-R01, APP-R02, APP-R11)
  - Given ClusterRepo 'bitnami' synced, when a member installs chart 'nginx' into namespace 'apps', then an App and a helm Operation pod are created
  - Given a helm operation pod running, when it completes, then the App status.summary reflects the release state
- `APP-UC02` [P1] Admin adds a private helm repository (APP-R05, APP-R09, APP-R10)
  - Given a private repo URL with basic-auth secret, when ClusterRepo is created, then the index downloads into a cached ConfigMap
  - Given enabled=false, when upstream changes, then Rancher does not pick them up
- `APP-UC03` [P2] Member upgrades an app with new values (APP-R02, APP-R03, APP-R12)
  - Given installed app 'web', when values are changed and upgrade runs, then the new values override chart defaults and status updates

## operations (OPS) - Cluster operations — etcd snapshot save/restore, certificate rotation and encryption key rotation CRDs with pause/cancel/TTL lifecycle.
- **Operation**: clusterRef, paused, cancel, ttl, phase, conditions
- **ETCDSnapshotSave**: s3Config, schedule
- **ETCDSnapshotRestore**: snapshotName
- **CertificateRotation**: regenerationDeadline
- **EncryptionKeyRotation**: rotateSecrets
- States Operation: Pending -> InProgress -> Succeeded | Failed | Canceled
- `OPS-R01` Operation CRDs (etcdsnapshotsaves, etcdsnapshotrestores, certificaterotations, encryptionkeyrotations) embed a shared OperationSpec with clusterRef, paused, cancel and ttl.
- `OPS-R02` paused halts execution and can be toggled; cancel is terminal, cannot be unset and requires deleting and recreating the operation to recover.
- `OPS-R03` ttl applies only to non-paused operations in a terminal state; default 0 expires immediately and a negative value means no expiry.
- `OPS-R04` Operation phases are Pending, InProgress, Succeeded, Failed and Canceled, reported in status.phase with conditions (max 32).
- `OPS-R05` ETCDSnapshotSave stores etcd snapshots to S3-compatible storage, optionally on a schedule.
- `OPS-R06` ETCDSnapshotRestore restores a named snapshot onto the cluster.
- `OPS-R07` CertificateRotation regenerates cluster certificates within a regeneration deadline.
- `OPS-R08` EncryptionKeyRotation rotates encryption keys and optionally rotates secrets.
- `OPS-R09` Operations are namespaced and associated to a cluster via spec.clusterRef; they execute through the cluster agent.
- `OPS-R10` status.observedGeneration and lastUpdated track controller progress and phase transitions.

**Stories:**
- `OPS-UC01` [P1] Admin takes an etcd snapshot (OPS-R01, OPS-R05, OPS-R04)
  - Given an ETCDSnapshotSave with S3 config on cluster c-1, when created, then the operation progresses Pending -> InProgress -> Succeeded
- `OPS-UC02` [P1] Admin restores a snapshot after failure (OPS-R06, OPS-R02)
  - Given a failed cluster, when ETCDSnapshotRestore references the snapshot, then the restore operation runs to completion
- `OPS-UC03` [P2] Admin rotates certificates with a deadline (OPS-R07, OPS-R03)
  - Given CertificateRotation with regenerationDeadline, when the deadline passes, then certificates are regenerated
- `OPS-UC04` [P3] Admin aborts a long-running operation (OPS-R02, OPS-R04)
  - Given an InProgress operation, when cancel is set to true, then it transitions to Canceled and cannot be resumed

## Non-functional
- `NF01` Tokens enforce TTL settings — auth-token-max-ttl-minutes default 129600 (90d), kubeconfig default 43200 (30d), kubeconfig max 129600.
- `NF02` Repo index refresh defaults to 1 hour; negative refreshInterval disables periodic updates.
- `NF03` RBAC bindings propagate to both the local cluster and downstream clusters with independent status conditions.
- `NF04` Operation CRDs cap status conditions at 32 and track observedGeneration for controller progress.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream rancher/rancher at commit d4fe7643adb4ecd3221ff014864f600b0a571f33 on branch main (coverage partial — API types and core controllers only).
- `A02` The legacy norman management API is treated as a compatibility surface over the same resources.
- `A03` Fleet, logging, monitoring and alerting manager integrations are referenced but their internals are out of scope.
- `A04` Catalog App persistence (CRD vs norman/steve aggregation) was not fully traced; the API shape is documented as observed.

## Constraints
- **team**: na: upstream open-source project; no delivery team constraint applies
- **deadline**: na: continuously released upstream software, no deadline
- **budget_monthly**: na: open-source Apache-2.0 project, no budget constraint
- **infra_allowed**: ['Kubernetes management cluster (required host for Rancher itself)', 'Downstream Kubernetes clusters managed via RKE2/K3s/AKS/EKS/GKE', 'etcd as the Kubernetes state store', 'S3-compatible object storage for etcd snapshots', 'OIDC/LDAP/SAML identity providers', 'Helm chart repositories (HTTP/S/OCI/git)']
- **infra_forbidden**: ['dedicated SQL database for application state (state lives in Kubernetes CRDs)', 'external message broker required for core control-plane flows', 'VM or bare-metal hypervisor agents for the management plane itself']

## Technical plan
- **language**: Go modules; servers and controllers share one binary
- **api**: Kubernetes CRDs plus norman/steve aggregated API for compatibility
- **frontend**: React dashboard (separate app) over the aggregated API; UIPlugin extension points
- **data**: Kubernetes API objects (CRDs, Secrets, ConfigMaps); no dedicated database
- **jobs**: long-running work as Operation CRDs executed by pods in the downstream cluster
- `D01` Model every Rancher resource as a Kubernetes CRD reconciled on the management cluster
  - because: One reconciliation model gives status conditions and observedGeneration for free; NF03 and NF04 rely on it and constraints require a Kubernetes management cluster (infra_allowed).
  - rejected: Custom datastore plus bespoke REST-only API
  - accepted_loss: Rancher itself must run on a Kubernetes cluster
  - revisit_when: A Kubernetes-free control plane becomes a requirement
- `D02` Propagate RBAC downstream via role-template bindings on each target cluster
  - because: Permissions must follow workloads; NF03 requires independent local and downstream status conditions.
  - rejected: Permissions enforced only in the management plane
  - accepted_loss: Bindings are reconciled once per downstream cluster
  - revisit_when: Downstream clusters become read-only views
- `D03` Run Helm releases and cluster operations as Kubernetes pods inside the downstream cluster
  - because: Work executes with cluster credentials close to the workload; NF04 bounds status conditions at 32 and constraints allow downstream Kubernetes clusters.
  - rejected: Executing all mutations centrally in the management plane
  - accepted_loss: Requires agent connectivity to every managed cluster
  - revisit_when: Air-gapped downstream clusters without agent access
- `D04` Store token secrets hashed in cattle-system namespace Secrets
  - because: AUT-R03/AUT-R04 require single-display secrets and hashed storage on the Kubernetes API.
  - rejected: Plaintext tokens in etcd or a separate secret store
  - accepted_loss: Secret rotation follows Kubernetes RBAC on cattle-system
  - revisit_when: External secret managers become a hard requirement
- `D05` Keep the legacy norman API as an aggregation layer over the same CRD resources
  - because: Existing clients keep working while controllers converge on the CRD model (A02).
  - rejected: Removing the norman surface in one release
  - accepted_loss: Two API surfaces to maintain during migration
  - revisit_when: Norman usage drops to zero in telemetry

## Data model
- **App**: name: string, releaseName: string, chart: string, values: map, version: int, namespace: string, helmVersion: string, resources: list
  - chart -> ClusterRepo (many-to-one)
  - releaseName -> HelmOperation (one-to-many)
- **ClusterRepo**: url: string, gitRepo: string, gitBranch: string, refreshInterval: duration, clientSecret: secret-ref, caBundle: string, enabled: bool, forceUpdate: bool
- **HelmOperation**: action: string, chart: string, version: string, releaseName: string, namespace: string, command: string, podName: string
  - releaseName -> App (many-to-one)
  - namespace -> Cluster (many-to-one)
- **UIPlugin**: entries: list, tabs: list
- **User**: username: string, displayName: string, principalIds: list, enabled: bool, mustChangePassword: bool, password: write-only
  - principalIds -> Principal (many-to-many)
  - userId -> Token (one-to-many)
  - username -> ClusterUserAttribute (one-to-many)
- **Principal**: provider: string, externalId: string, displayName: string
  - principalIds -> User (many-to-many)
  - userPrincipal -> Token (one-to-many)
- **Token**: name: string, userPrincipal: string, groupPrincipals: list, userId: string, ttl: duration, expiresAt: timestamp, expired: bool, enabled: bool, isDerived: bool, lastUsedAt: timestamp
  - userId -> User (many-to-one)
  - userPrincipal -> Principal (many-to-one)
- **ClusterUserAttribute**: groups: list, lastRefresh: timestamp, needsRefresh: bool, enabled: bool
  - username -> User (many-to-one)
- **Cluster**: name: string, namespace: string, spec: provisioning spec, status: observed status
  - spec.machinePools -> MachinePool (one-to-many)
  - spec.driver -> KontainerDriver (many-to-one)
  - status.clusterName -> ManagementCluster (one-to-one)
  - clusterName -> Project (one-to-many)
  - clusterRef -> Operation (one-to-many)
- **MachinePool**: name: string, etcdRole: bool, controlPlaneRole: bool, workerRole: bool, autoscaling: map
  - machinePools -> Cluster (many-to-one)
- **KontainerDriver**: name: string, url: string, whitelistDomains: list
- **ManagementCluster**: displayName: string, kubeConfig: write-only, driver: string, apiEndpoint: string, serviceAccountToken: string
  - driver -> KontainerDriver (many-to-one)
  - clusterName -> Cluster (one-to-one)
- **Operation**: clusterRef: string, paused: bool, cancel: bool, ttl: duration, phase: enum, conditions: list
  - clusterRef -> Cluster (many-to-one)
- **ETCDSnapshotSave**: s3Config: map, schedule: cron
  - clusterRef -> Cluster (many-to-one)
- **ETCDSnapshotRestore**: snapshotName: string
  - clusterRef -> Cluster (many-to-one)
- **CertificateRotation**: regenerationDeadline: timestamp
  - clusterRef -> Cluster (many-to-one)
- **EncryptionKeyRotation**: rotateSecrets: bool
  - clusterRef -> Cluster (many-to-one)
- **Project**: displayName: string, description: string, clusterName: string, resourceQuota: map, namespaceDefaultResourceQuota: map, containerDefaultResourceLimit: map, status: conditions
  - clusterName -> Cluster (many-to-one)
  - members -> ProjectMember (one-to-many)
  - projectId -> Namespace (one-to-many)
- **ProjectMember**: userPrincipalName: string, roleTemplateName: string
  - roleTemplateName -> RoleTemplate (many-to-one)
  - userPrincipalName -> ProjectRoleTemplateBinding (one-to-one)
- **Namespace**: projectId annotation: string
  - projectId -> Project (many-to-one)
- **GlobalRole**: rules: list, fleetWorkspacePermission: string
  - globalRoleName -> GlobalRoleBinding (one-to-many)
- **GlobalRoleBinding**: userName: string, groupPrincipalName: string, userPrincipalName: string, globalRoleName: string
  - globalRoleName -> GlobalRole (many-to-one)
  - userName -> User (many-to-one)
  - userPrincipalName -> Principal (many-to-one)
- **RoleTemplate**: displayName: string, rules: list, clusterScopedRules: list, context: enum, builtin: bool, external: bool, hidden: bool, locked: bool, roleTemplateNames: list, creator defaults: map
  - roleTemplateNames -> RoleTemplate (many-to-many)
  - roleTemplateName -> ProjectRoleTemplateBinding (one-to-many)
  - roleTemplateName -> ClusterRoleTemplateBinding (one-to-many)
  - roleTemplateName -> ProjectMember (one-to-many)
- **ProjectRoleTemplateBinding**: projectName: string, userPrincipalName: string, roleTemplateName: string
  - projectName -> Project (many-to-one)
  - roleTemplateName -> RoleTemplate (many-to-one)
  - userPrincipalName -> Principal (many-to-one)
- **ClusterRoleTemplateBinding**: clusterName: string, userPrincipalName: string, roleTemplateName: string
  - clusterName -> Cluster (many-to-one)
  - roleTemplateName -> RoleTemplate (many-to-one)
  - userPrincipalName -> Principal (many-to-one)

## Contracts
- Contract `management-crud` [http] clusters -> apps -> operations -> projects -> rbac -> auth (RCH-R01, PRJ-R01, RBA-R10, OPS-R01)
  - idempotency: Kubernetes API semantics: create/update are generation-tracked (observedGeneration)
- Contract `helm-release` [job] apps -> cluster-agent (APP-R11, APP-R03)
  - idempotency: helm upgrade is release-scoped; the Operation carries action, chart, version and namespace
  - on_failure: Operation status.phase records Failed; App status.summary shows the error (APP-R03)
- Contract `cluster-operations` [job] operations -> cluster-agent (OPS-R01, OPS-R04, OPS-R09)
  - idempotency: Operation CRDs embed OperationSpec; paused/cancel/ttl make retries safe (OPS-R02)
  - on_failure: phase Failed or Canceled is persisted; cancel is terminal and requires recreating the operation
- Contract `rbac-propagation` [event] rbac -> clusters (RBA-R10, RBA-R11, RBA-R12)
  - idempotency: Binding status tracks local and downstream conditions independently (RBA-R11)
  - on_failure: Downstream condition set to Error; binding remains until corrected
- Contract `sso-login` [http] OIDC identity providers -> auth (AUT-R02, AUT-R08)
  - idempotency: na: interactive login; tokens carry expiresAt and are rejected once expired
- Contract `repo-index-refresh` [http] Helm chart repositories -> apps (APP-R05, APP-R06, APP-R08)
  - idempotency: Index cached in a ConfigMap; refreshInterval and forceUpdate control refresh (APP-R06)
- Contract `group-membership-sync` [job] OIDC identity providers -> auth (AUT-R09, AUT-R02)
  - idempotency: ClusterUserAttribute.needsRefresh dedupes repeated syncs (AUT-R09)
  - on_failure: needsRefresh stays true and the attribute is retried on the next refresh cycle

---
Gate status: OK
