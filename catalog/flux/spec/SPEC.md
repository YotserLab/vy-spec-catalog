# Spec (generated; do not edit)

**GitOps toolkit CLI and API surface that keeps Kubernetes cluster state converged to configuration declared in git or OCI sources, with kustomize and helm delivery, notifications and image automation.**  (size L)

**Users:** cluster_admin: Platform operator who installs Flux controllers, configures tenants, secrets, providers and RBAC; gitops_operator: Operator who creates, inspects, suspends, resumes and reconciles Flux resources through the flux CLI or manifests; developer: Git author who writes Kustomization, HelmRelease and source manifests in repositories without cluster access; ci_automation: CI/CD pipeline or bot that triggers reconciliations, pushes OCI artifacts and reads status via CLI or API; viewer: Read-only observer who inspects resource status, events, logs and diffs

**Scope:** Source resource model: GitRepository, OCIRepository, HelmRepository, HelmChart, Bucket and ExternalArtifact producing OCI artifacts; Kustomization CRD: git/OCI-sourced manifest delivery with prune, wait, health checks, dependsOn ordering and drift diff; HelmRelease CRD: chart source references, version ranges, values from ConfigMaps/Secrets, install/upgrade remediation and test hooks; Image automation: ImageRepository scanning, ImagePolicy tag selection and ImageUpdateAutomation committing updates back to git or OCI; Notifications: Provider services, Alert event bindings with templates and Receiver webhook endpoints with authentication; flux CLI surface: create/get/export/delete/suspend/resume/reconcile/diff/build/tree/trace/logs/events plus OCI artifact push/pull, bootstrap/install/uninstall/manifests, tenants, envsubst, migrate and plugins

**Out of scope:** Reconciliation internals of the controller binaries (source-controller, kustomize-controller, helm-controller, notification-controller, image-automation-controller, image-reflector-controller); fluxcd/flux, fluxcd/helm-charts and other sibling repositories; Kubernetes itself, Helm binary internals and kustomize rendering engine details beyond how Flux invokes them; Flux Dashboard and other UI projects

## sources (SRC) - Source-controller resource model and flux CLI surface for GitRepository, OCIRepository, HelmRepository, HelmChart, Bucket and ExternalArtifact sources producing OCI artifacts.
- **GitRepository**: url, ref, secret_ref, interval, provider, ignore, suspend
- **OCIRepository**: url, ref, secret_ref, interval, layer_selector, suspend
- **HelmRepository**: url, type, interval, secret_ref, suspend
- **HelmChart**: spec, source_ref, interval, suspend
- **Bucket**: endpoint, bucket_name, region, secret_ref, interval, suspend
- **Artifact**: path, url, digest, last_update_time
- States GitRepository: absent -> ready | failed
- States OCIRepository: absent -> ready | failed
- States HelmRepository: absent -> ready | failed
- States HelmChart: absent -> ready | failed
- States Bucket: absent -> ready | failed
- `SRC-R01` Sources are Kubernetes CRDs (GitRepository, OCIRepository, HelmRepository, HelmChart, Bucket) that fetch remote content and publish it as OCI artifacts on .status.artifact.
- `SRC-R02` Every source declares an interval controlling how often the controller polls the remote; reconciliation can also be forced via flux reconcile source.
- `SRC-R03` GitRepository supports branch, tag, semver and commit refs plus provider presets (github, gitlab, bitbucket-server, gitea, generic) and ignore rules.
- `SRC-R04` OCIRepository and HelmChart pull content from OCI registries; HelmChart references a HelmRepository or OCIRepository via sourceRef.
- `SRC-R05` Bucket sources read artifacts from S3-compatible object storage endpoints.
- `SRC-R06` Registry and git credentials are Kubernetes Secrets referenced by secretRef; the flux CLI provides create secret commands for git, helm, oci, proxy, tls, receiver and notation.
- `SRC-R07` suspend=true pauses polling; resume clears it; status shows Ready/Reconciling conditions with the last fetched revision.
- `SRC-R08` flux create source, get source, export source and delete source manage sources declaratively; export emits YAML for git storage.
- `SRC-R09` Sources are namespaced and can be referenced by Kustomizations and HelmReleases in the same or other namespaces via cross-namespace reference rules.
- `SRC-R10` Source status exposes the artifact URL, digest and revision so downstream resources pin to immutable content.
- `SRC-R11` flux pull/push artifact moves OCI artifacts between registries or the local OCI layout, enabling offline or registry-to-registry flows.
- `SRC-R12` flux build artifact renders the artifact content (e.g., kustomize build or helm template output) without applying it.

**Stories:**
- `SRC-UC01` [P1] Operator registers a git repository as a Flux source (SRC-R01, SRC-R02, SRC-R03, SRC-R08)
  - Given a GitRepository URL and branch, when flux create source git runs, then the CRD is created and the controller fetches the repo into an artifact
  - Given new commits pushed, when the interval elapses or reconcile is forced, then .status.artifact updates to the new revision
- `SRC-UC02` [P1] Operator consumes a Helm chart published to an OCI registry (SRC-R04, SRC-R06)
  - Given an OCIRepository pointing at an OCI chart registry with a pull secret, when it reconciles, then the chart layers are exposed as an artifact for HelmRelease
- `SRC-UC03` [P2] Operator mirrors an artifact between registries (SRC-R11)
  - Given an OCI artifact in registry A, when flux pull artifact fetches it and push artifact targets registry B, then the same digest exists in B
- `SRC-UC04` [P3] Operator inspects why a source is failing (SRC-R07, SRC-R10)
  - Given a failing GitRepository, when flux get sources -A runs, then the Ready condition shows the failure reason and last revision

## kustomizations (KUS) - Kustomization CRD and flux CLI surface for GitOps delivery of plain manifests: path, prune, wait, health checks, dependencies and drift detection.
- **Kustomization**: name, namespace, path, source_ref, prune, wait, interval, timeout, depends_on, health_checks, post_build, suspend
- **DependencyReference**: name, namespace
- **CrossNamespaceSourceReference**: kind, name, namespace
- States Kustomization: absent -> ready | failed | suspended
- `KUS-R01` A Kustomization references a source (usually GitRepository) and a path inside its artifact where manifests live.
- `KUS-R02` postBuild substitution replaces ${VAR} placeholders in manifests with values from config maps, secrets or CLI flags before apply.
- `KUS-R03` prune=true garbage-collects cluster resources previously applied by this Kustomization but no longer present in source.
- `KUS-R04` wait=true blocks reconciliation until all applied resources report Ready; healthChecks names workloads to assess explicitly.
- `KUS-R05` dependsOn orders Kustomizations so a Kustomization reconciles only after its dependencies are Ready, supporting '<name>' and '<namespace>/<name>' formats.
- `KUS-R06` interval controls polling; timeout bounds a single reconciliation attempt.
- `KUS-R07` suspend=true pauses reconciliation; resume clears it; delete removes the Kustomization and, with prune semantics, may clean up applied resources.
- `KUS-R08` flux create kustomization, get kustomization, export kustomization, delete kustomization, suspend/resume and reconcile kustomization cover the lifecycle.
- `KUS-R09` flux diff kustomization compares the source-rendered manifests against live cluster state and exits non-zero on drift.
- `KUS-R10` flux build kustomization renders the kustomize output locally without contacting the cluster.
- `KUS-R11` flux tree kustomization prints the object hierarchy of resources managed by the Kustomization.
- `KUS-R12` Kustomization status reports Ready/Reconciling conditions, last applied revision and per-resource health.
- `KUS-R13` Cross-namespace source references require the source namespace to allow them via the source's or cluster's reference grant configuration.
- `KUS-R14` Deletion of a Kustomization does not automatically delete applied resources unless prune was enabled and the controller performs finalization.

**Stories:**
- `KUS-UC01` [P1] Operator deploys manifests from a git path with pruning and health waiting (KUS-R01, KUS-R03, KUS-R04, KUS-R05)
  - Given a Kustomization with prune and wait, when source changes remove a Deployment, then the cluster resource is deleted and reconciliation waits for Ready
  - Given dependsOn another Kustomization, when the dependency is not Ready, then this Kustomization stays pending
- `KUS-UC02` [P1] Operator detects drift between git and cluster (KUS-R09)
  - Given a manual kubectl edit diverging from git, when flux diff kustomization runs, then it prints the diff and exits non-zero
- `KUS-UC03` [P2] Operator previews rendered manifests before applying (KUS-R10, KUS-R02)
  - Given postBuild vars, when flux build kustomization runs, then it prints the substituted manifests without touching the cluster
- `KUS-UC04` [P2] Operator pauses delivery during an incident (KUS-R07)
  - Given suspend set via CLI, when new commits arrive, then no reconciliation occurs until resume

## helmreleases (HR) - HelmRelease CRD and flux CLI surface for GitOps Helm delivery: chart sources, version ranges, values, install/upgrade and drift handling.
- **HelmRelease**: name, namespace, chart_spec, interval, timeout, install, upgrade, test, depends_on, suspend
- **HelmChartSpec**: chart, version, source_ref, interval
- **HelmChartTemplate**: spec, values, release_name, target_namespace
- States HelmRelease: absent -> ready | failed | suspended
- `HR-R01` A HelmRelease references a chart through chart.spec.sourceRef pointing to a HelmRepository, GitRepository or Bucket source plus chart name and optional version range.
- `HR-R02` version accepts exact versions or semver ranges; the newest matching chart version is selected unless pinned.
- `HR-R03` values can be inline or loaded from ConfigMaps and Secrets referenced in the HelmRelease spec.
- `HR-R04` releaseName and targetNamespace control where the Helm release is installed; storage namespace defaults to the HelmRelease namespace.
- `HR-R05` install and upgrade sections configure remediation (retries, remediation retries) and strategy (e.g., retry-on-failure) for failed operations.
- `HR-R06` test configuration runs Helm test hooks after install or upgrade when enabled.
- `HR-R07` dependsOn orders HelmReleases so dependent releases reconcile only after their dependencies are Ready.
- `HR-R08` interval controls chart and release polling; timeout bounds reconciliation; suspend pauses and resume restarts.
- `HR-R09` flux create helmrelease, get helmrelease, export helmrelease, delete helmrelease, suspend/resume and reconcile helmrelease manage the lifecycle.
- `HR-R10` flux diff helmrelease shows differences between the rendered chart and the deployed release.
- `HR-R11` flux build helmrelease renders chart templates locally with values substitution, without cluster access.
- `HR-R12` HelmRelease status reports Ready/Reconciling conditions, chart version, last applied revision and per-resource health when wait is enabled.
- `HR-R13` Deleting a HelmRelease does not uninstall the Helm release unless the uninstall finalizer semantics configured for the release apply.
- `HR-R14` flux logs helmrelease and flux events surface controller logs and Kubernetes events for debugging release failures.

**Stories:**
- `HR-UC01` [P1] Operator deploys a Helm chart from a git-stored HelmRelease (HR-R01, HR-R03, HR-R09)
  - Given a HelmRelease with chart sourceRef and values, when created, then helm-controller installs or upgrades the release and reports Ready
  - Given a new chart version matching the range, when the interval elapses, then the release upgrades automatically
- `HR-UC02` [P1] Operator checks drift on a managed Helm release (HR-R10)
  - Given manual changes to release resources, when flux diff helmrelease runs, then differences are printed
- `HR-UC03` [P2] Operator previews rendered manifests (HR-R11)
  - Given values files, when flux build helmrelease runs, then rendered templates print locally
- `HR-UC04` [P2] Failed upgrade auto-remediates (HR-R05)
  - Given upgrade remediation configured, when an upgrade fails, then helm-controller retries or rolls back per strategy

## image-automation (IMG) - Image automation resource model: ImageRepository scanning, ImagePolicy selection rules and ImageUpdateAutomation committing updated image tags back to git or OCI.
- **ImageRepository**: image, interval, secret_ref, provider, suspend
- **ImagePolicy**: image_repository_ref, policy, filter_tags, digest_semver, numerical_order
- **ImageUpdateAutomation**: interval, source_ref, git_repository_ref, git_writer, checkout, commit_author, suspend
- States ImageRepository: absent -> ready | failed | suspended
- States ImagePolicy: absent -> ready | failed
- States ImageUpdateAutomation: absent -> ready | failed | suspended
- `IMG-R01` ImageRepository scans a container registry for tags of an image and publishes them as status; interval controls scan frequency.
- `IMG-R02` ImagePolicy selects which scanned tag to deploy using filterTags patterns plus policies like semver, alphabetical or numerical order.
- `IMG-R03` digestSemver and numericalOrder refine selection when multiple tags match, including digest-pinned comparisons.
- `IMG-R04` ImageUpdateAutomation watches ImagePolicies and, on change, updates image references in manifests stored in a GitRepository (or OCI) and commits the change.
- `IMG-R05` gitWriter credentials come from a Kubernetes Secret referenced by the automation; checkout config controls branch and paths.
- `IMG-R06` commitAuthor configures the git identity used for automation commits.
- `IMG-R07` ImageUpdateAutomation can target specific paths within the repository and supports marker comments delimiting updatable blocks.
- `IMG-R08` suspend pauses scanning and updating; resume restarts; flux get image, export image and delete image manage all three resource kinds.
- `IMG-R09` flux reconcile image forces an immediate scan or update cycle for ImageRepository, ImagePolicy or ImageUpdateAutomation.
- `IMG-R10` Status of each resource exposes scan/update times, selected tags and commit SHAs for observability.
- `IMG-R11` Image automation integrates with notifications so failures and commits can alert operators.
- `IMG-R12` Providers (e.g., AWS ECR, Azure ACR, GCP GAR) can be set on ImageRepository for registry-specific authentication.

**Stories:**
- `IMG-UC01` [P1] Operator automates deployment of new container image tags (IMG-R01, IMG-R02, IMG-R04)
  - Given an ImageRepository scanning a registry and an ImagePolicy picking the latest semver tag, when a new tag is pushed, then ImageUpdateAutomation commits the updated manifest to git
- `IMG-UC02` [P1] Operator restricts which tags are deployable (IMG-R02, IMG-R03)
  - Given filterTags 'v[0-9]+\.[0-9]+\.[0-9]+' and semver policy, when tags v1.2.3 and latest exist, then only semver tags are candidates and the highest wins
- `IMG-UC03` [P2] Operator pauses automation during a freeze (IMG-R08)
  - Given suspend set on ImageUpdateAutomation, when new tags appear, then no commits are made until resumed

## notifications (NOT) - Notification-controller resource model: Providers for external services, Alerts with templated events and Receivers exposing webhook endpoints with authentication.
- **Provider**: name, type, secret_ref, address, suspend, interval
- **Alert**: name, namespace, provider_ref, event_sources, event_metadata, summary, suspend
- **Receiver**: name, namespace, type, secret_ref, address, events, suspend
- States Provider: absent -> ready | failed | suspended
- States Alert: absent -> ready | failed | suspended
- States Receiver: absent -> ready | failed | suspended
- `NOT-R01` A Provider configures an external notification service (Slack, Discord, Microsoft Teams, Google Chat, Rocket.Chat, Opsgenie, generic webhook, Azure DevOps) with credentials in a Secret.
- `NOT-R02` An Alert binds event sources (Flux resources like Kustomization, HelmRelease, GitRepository) to a Provider and defines summary and metadata templates.
- `NOT-R03` Alerts fire on resource events such as reconciliation failures, suspended state changes and ready transitions, filtered by event sources and metadata.
- `NOT-R04` A Receiver exposes an HTTP webhook endpoint that forwards incoming requests to the notification-controller for alerting external systems.
- `NOT-R05` Receiver authentication uses a Kubernetes Secret with username/password, token or TLS client certificates.
- `NOT-R06` Receiver events select which webhook events trigger notifications; receivers can be suspended independently.
- `NOT-R07` flux create alert, create alert-provider (provider), create receiver and the matching get/export/delete/suspend/resume/reconcile commands cover the lifecycle.
- `NOT-R08` flux create secret receiver generates the credentials secret expected by a Receiver.
- `NOT-R09` Provider and Alert resources are namespaced; Receivers are namespaced and addressable by URL path for external callers.
- `NOT-R10` Notification failures surface on resource status conditions and Kubernetes events, not retries inside this CLI.
- `NOT-R11` flux alerts can be tested via flux reconcile receiver or by sending requests to the receiver endpoint.

**Stories:**
- `NOT-UC01` [P1] Operator routes Kustomization failures to Slack (NOT-R01, NOT-R02, NOT-R03)
  - Given a Slack Provider and an Alert on Kustomizations, when a Kustomization fails reconciliation, then a templated message is posted to Slack
- `NOT-UC02` [P1] External CI triggers Flux alerts through a webhook (NOT-R04, NOT-R05)
  - Given a Receiver with basic-auth secret, when an external system POSTs to its endpoint, then the event is processed and notifications fire
- `NOT-UC03` [P2] Operator silences noisy alerts during maintenance (NOT-R06, NOT-R07)
  - Given suspend on the Alert, when resources change state, then no notifications are sent until resumed

## cli-operations (CLI) - flux CLI operational surface: inspection commands (get/export/diff/tree/trace/logs/events/stats/readiness), lifecycle controls, bootstrap/install/uninstall/manifests, tenants, envsubst, migrate and plugins.
- **FluxCLI**: command, namespace, kubeconfig, output
- **Tenant**: name, namespace, target_namespace, components
- **Plugin**: name, version, source
- `CLI-R01` Every flux command is namespace-scoped via -n/--namespace and targets the Kubernetes API through kubeconfig; there is no daemon or local state.
- `CLI-R02` flux get <kind> lists resources with Ready status; flux get all aggregates every managed kind in one call.
- `CLI-R03` flux export <kind> prints resource YAML for committing to git; flux create <kind> applies or updates CRDs declaratively.
- `CLI-R04` flux suspend and flux resume toggle the suspend flag across resource kinds; flux delete removes CRDs.
- `CLI-R05` flux reconcile <kind> forces immediate reconciliation by annotating the resource; it waits for readiness unless --timeout is exceeded.
- `CLI-R06` flux diff shows differences between source and cluster for kustomizations and helmreleases; flux build renders manifests locally.
- `CLI-R07` flux tree prints the hierarchy of objects managed by a resource; flux trace follows an object through the GitOps pipeline stages.
- `CLI-R08` flux logs and flux events surface controller logs and Kubernetes events for debugging.
- `CLI-R09` flux bootstrap installs Flux controllers plus a root GitRepository and Kustomization from a git URL for GitHub, GitLab, Bitbucket Server or Gitea providers; install/upgrade/uninstall/manifests manage the controller deployment itself.
- `CLI-R10` flux create tenant deploys a tenant-scoped set of Flux controllers into dedicated namespaces for multi-tenancy.
- `CLI-R11` flux envsubst substitutes environment variables in manifests piped through stdin, supporting the ${VAR} syntax used by postBuild.
- `CLI-R12` flux migrate upgrades Flux CRDs to their latest API versions.
- `CLI-R13` flux push/pull artifact transfers OCI artifacts between local OCI layout and registries; flux build artifact renders artifact content locally.
- `CLI-R14` flux plugin install/search/list/update/uninstall manages CLI plugins extending the command surface.
- `CLI-R15` flux check validates cluster prerequisites and installation health; flux stats, readiness, status, cluster-info, version, names, object, resource-arg, completion, docgen and oci are auxiliary utilities.

**Stories:**
- `CLI-UC01` [P1] Operator bootstraps Flux on a cluster from a git repo (CLI-R09)
  - Given a git URL and provider, when flux bootstrap github runs, then controllers deploy to flux-system and a root Kustomization points at the repo
- `CLI-UC02` [P1] Operator inspects delivery health across resources (CLI-R02, CLI-R08, CLI-R15)
  - Given deployed Flux resources, when flux get all and flux check run, then statuses and prerequisite checks are reported
- `CLI-UC03` [P2] Operator forces reconciliation after pushing a fix (CLI-R05)
  - Given a Kustomization, when flux reconcile kustomization runs, then the resource reconciles immediately and the command waits for Ready
- `CLI-UC04` [P3] CI pushes an OCI artifact for Flux consumption (CLI-R13)
  - Given a built artifact tarball, when flux push artifact targets an OCI registry, then an OCIRepository or source can reference it by digest

## Non-functional
- `NF01` The flux CLI is a single Go binary using Cobra; every command operates against the Kubernetes API via kubeconfig with namespace scoping.
- `NF02` Flux resources are Kubernetes CRDs reconciled by dedicated controllers; this repository ships the CLI, manifests, CRDs and docs, not the controllers.
- `NF03` All managed resources are namespaced except cluster-scoped variants; status is reported on .status.conditions with Ready/Reconciling states.
- `NF04` Secrets for registry, git, Helm, proxy, TLS, receiver webhook and Notation verification are stored as Kubernetes Secrets referenced by name.
- `NF05` OCI artifacts pushed or pulled by the CLI are addressed as <registry>/<repo>:<tag> and support digest pinning and OCI layout.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream fluxcd/flux2 at commit a5f89e58fdd6ee4e803ab1694c96f7e5b9983a9f on branch main.
- `A02` Coverage focuses on the flux CLI command surface and the GitOps Toolkit resource model it manages; controller internals live in sibling repositories (source-controller, kustomize-controller, helm-controller, notification-controller, image-automation-controller, image-reflector-controller).
- `A03` flux2 depends on the controller API Go modules (source-controller/api v1.10.2, kustomize-controller/api v1.10.2, helm-controller/api v1.7.2, notification-controller/api v1.10.1, image-automation-controller/api v1.3.1, image-reflector-controller/api v1.3.1), so the CRD contract is part of this spec even though reconciliation code is not.

## Constraints
- **team**: FluxCD engineering team (CNCF graduated project)
- **deadline**: na: rolling releases on main
- **budget_monthly**: na: open-source CNCF project without a dedicated budget
- **infra_allowed**: ['Kubernetes', 'git repositories', 'OCI registries', 'Helm', 'kustomize', 'S3/GCS/Azure Blob storage']
- **infra_forbidden**: ['Kafka', 'Elasticsearch']

## Technical plan
- **cli**: Go single binary using Cobra; every command targets the Kubernetes API via kubeconfig (NF01)
- **controllers**: six Go controllers: source, kustomize, helm, notification, image-reflector, image-automation
- **api**: Kubernetes CRDs reconciled against the Kubernetes API server as the only state store
- **sources**: git repositories, OCI registries, Helm repositories and S3-compatible buckets producing OCI artifacts
- **delivery**: kustomize and helm rendering performed by controllers, applied through the Kubernetes API
- `D01` Use the Kubernetes API server and CRDs as the sole state store; the flux CLI is stateless
  - because: GitOps convergence targets the cluster itself; constraints.infra_allowed includes Kubernetes and NF01 specifies a kubeconfig-driven CLI with no daemon
  - rejected: a separate database or daemon tracking desired state
  - accepted_loss: cluster availability gates every operation
  - revisit_when: air-gapped or non-Kubernetes targets become a requirement
- `D02` Have sources publish immutable OCI artifacts on .status.artifact and pin downstream resources by digest
  - because: SRC-R10 guarantees reproducible, drift-detectable builds (KUS-R09)
  - rejected: controllers reading git directly at apply time
  - accepted_loss: extra artifact storage and a pull step per reconciliation
  - revisit_when: artifact storage costs dominate
- `D03` Commit image tag updates back to git or OCI instead of mutating cluster state directly
  - because: IMG-R04 keeps git as source of truth and preserves an auditable commit history
  - rejected: in-place image updates via kubectl
  - accepted_loss: requires write credentials to the source repository
  - revisit_when: commit latency or credential sprawl becomes a problem
- `D04` Route notifications through provider/alert/receiver CRDs with credentials in Secrets
  - because: NOT-R10 keeps delivery concerns inside the notification-controller rather than every controller
  - rejected: synchronous notification calls from each controller
  - accepted_loss: notification delivery is at-least-once via Kubernetes events
  - revisit_when: stronger delivery guarantees are required

## Data model
- **FluxCLI**: command, namespace, kubeconfig, output
- **Tenant**: name, namespace, target_namespace, components
- **Plugin**: name, version, source
- **HelmRelease**: name, namespace, chart_spec, interval, timeout, install, upgrade, test, depends_on, suspend
  - chart_spec -> HelmChartSpec (one-to-one)
  - chart_spec.sourceRef -> GitRepository (many-to-one)
  - chart_spec.sourceRef -> HelmRepository (many-to-one)
  - chart_spec.sourceRef -> Bucket (many-to-one)
- **HelmChartSpec**: chart, version, source_ref, interval
  - chart -> HelmChart (many-to-one)
- **HelmChartTemplate**: spec, values, release_name, target_namespace
- **ImageRepository**: image, interval, secret_ref, provider, suspend
- **ImagePolicy**: image_repository_ref, policy, filter_tags, digest_semver, numerical_order
  - image_repository_ref -> ImageRepository (many-to-one)
- **ImageUpdateAutomation**: interval, source_ref, git_repository_ref, git_writer, checkout, commit_author, suspend
  - policy_ref -> ImagePolicy (many-to-one)
  - git_repository_ref -> GitRepository (many-to-one)
- **Kustomization**: name, namespace, path, source_ref, prune, wait, interval, timeout, depends_on, health_checks, post_build, suspend
  - source_ref -> GitRepository (many-to-one)
  - source_ref -> OCIRepository (many-to-one)
  - source_ref -> Bucket (many-to-one)
  - depends_on -> DependencyReference (one-to-many)
- **DependencyReference**: name, namespace
  - name -> Kustomization (many-to-one)
- **CrossNamespaceSourceReference**: kind, name, namespace
- **Provider**: name, type, secret_ref, address, suspend, interval
- **Alert**: name, namespace, provider_ref, event_sources, event_metadata, summary, suspend
  - provider_ref -> Provider (many-to-one)
- **Receiver**: name, namespace, type, secret_ref, address, events, suspend
- **GitRepository**: url, ref, secret_ref, interval, provider, ignore, suspend
  - status.artifact -> Artifact (one-to-many)
- **OCIRepository**: url, ref, secret_ref, interval, layer_selector, suspend
  - status.artifact -> Artifact (one-to-many)
- **HelmRepository**: url, type, interval, secret_ref, suspend
  - status.artifact -> Artifact (one-to-many)
- **HelmChart**: spec, source_ref, interval, suspend
  - source_ref -> HelmRepository (many-to-one)
  - status.artifact -> Artifact (one-to-many)
- **Bucket**: endpoint, bucket_name, region, secret_ref, interval, suspend
  - status.artifact -> Artifact (one-to-many)
- **Artifact**: path, url, digest, last_update_time

## Contracts
- Contract `source_reconcile` [job] sources -> kustomizations -> helmreleases (SRC-R01, SRC-R02, SRC-R07, SRC-R10)
  - idempotency: each poll converges to the remote revision; artifact digest pins make re-fetches idempotent
  - on_failure: a failed fetch sets Ready=False on the source; downstream resources keep the last good artifact (SRC-R07)
- Contract `kustomization_apply` [job] kustomizations -> Kubernetes API server (KUS-R03, KUS-R04, KUS-R05, KUS-R06, KUS-R09, KUS-R12)
  - idempotency: prune and wait make repeated reconciliations converge to the same cluster state
  - on_failure: reconciliation retries on the next interval; failure surfaces as a Ready=False condition (KUS-R06,KUS-R12)
- Contract `helmrelease_deploy` [job] helmreleases -> Kubernetes API server -> Helm (HR-R01, HR-R02, HR-R03, HR-R05, HR-R06, HR-R07)
  - idempotency: helm install/upgrade is release-name idempotent; dependsOn ordering prevents partial rollouts
  - on_failure: install/upgrade remediation retries per spec; test hooks run only when enabled (HR-R05,HR-R06)
- Contract `image_update_commit` [job] image-automation -> Git providers (GitHub/GitLab/Bitbucket/Gitea) -> OCI registries (IMG-R04, IMG-R05, IMG-R07, IMG-R10)
  - idempotency: automation commits are marker-delimited and path-scoped; re-runs converge to the selected tag
  - on_failure: commit failure is reported on resource status; the next interval retries the scan/update (IMG-R10)
- Contract `notification_dispatch` [event] notifications -> Notification providers (Slack/Discord/webhook) (NOT-R01, NOT-R02, NOT-R03, NOT-R04, NOT-R10)
  - idempotency: alerts dedupe on resource event + provider; receivers forward each webhook once
  - on_failure: delivery failures surface on resource status conditions; the CLI performs no retries (NOT-R10)
- Contract `cli_api_surface` [http] cli-operations -> Kubernetes API server (CLI-R01, CLI-R03, CLI-R04, CLI-R05, CLI-R09)
  - idempotency: get/export/create/delete map to CRD operations; reconcile is an idempotent annotation

---
Gate status: OK
