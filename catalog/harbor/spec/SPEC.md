# Spec (generated; do not edit)

**OCI-compliant container registry storing images and artifacts in RBAC-scoped projects with scanning, retention, replication and webhooks.**  (size L)

**Users:** system_admin: Harbor operator who manages users, authentication providers, registries, system configuration and global policies; project_admin: Project owner or projectAdmin member who manages members, metadata, quotas, scan settings and project-level policies; developer: Project member allowed to push and pull artifacts, manage tags and trigger scans within assigned projects; guest: Read-only project member allowed to pull artifacts and view scan results without push or admin rights; limited_guest: Guest member restricted from listing repositories or seeing certain metadata; robot: Automated client authenticated by a scoped robot account token instead of a user credential

**Scope:** Project lifecycle: naming rules, owner, public/private visibility, metadata, registry binding, quotas, soft delete; Artifact storage model: project/repository/artifact/tag hierarchy, digests, push/pull timestamps, labels, immutability; Vulnerability and SBOM scanning: scanner registration, scan job lifecycle, scan-all executions, reports and CVE allowlist; Tag retention policies: rule kinds, trigger kinds, dry-run executions and retention history; Replication policies: source/destination registries, filters, triggers, deletion propagation, executions; Webhook notifications: endpoints, notify types, event topics and payload formats; Access control: local/OIDC/LDAP identities, project member roles, robot accounts and the permission evaluator

**Out of scope:** Registry proxy cache internals and distribution storage driver details; Jobservice worker pool, task retry and queue internals beyond execution status semantics; Portal UI component internals and localization; P2P preheat/CDN distribution controllers; Garbage collection blob mark-and-sweep algorithm internals; Trivy and third-party scanner engine internals

## projects (PRJ) - Project lifecycle: naming validation, owner, public/private visibility via metadata, arbitrary metadata, registry binding, per-project quotas, CVE allowlist and soft delete.
- **Project**: project_id, name, owner_id, metadata, registry_id, deleted, creation_time, update_time
- **ProjectMetadata**: project_id, name, value
- **CVEAllowlist**: project_id, cve_id, ignore_count, creation_time, update_time
- **Quota**: ref_id, ref_type, resource, hard_limit, soft_limit
- States Project: active -> deleted
- `PRJ-R01` A project name must be 1-255 characters, lowercase, matching lowercase alphanumerics separated by dots, underscores or hyphens.
- `PRJ-R02` Creating a project requires a valid owner user id; projects without an owner are rejected.
- `PRJ-R03` Public visibility is stored as project metadata key 'public' set to 'true'; public projects allow unauthenticated artifact pulls.
- `PRJ-R04` Projects are private by default; anonymous users cannot list projects or pull artifacts from private projects.
- `PRJ-R05` A project may be bound to a registry via registry_id so its artifacts are stored on that registry instead of the default.
- `PRJ-R06` Project metadata is free-form key-value storage used for public flag, CVE allowlist settings and custom attributes.
- `PRJ-R07` A per-project quota limits storage consumption in bytes; a limit value of -1 means unlimited.
- `PRJ-R08` A project quota may define soft and hard limits; exceeding the soft limit emits QUOTA_WARNING and the hard limit emits QUOTA_EXCEED.
- `PRJ-R09` The CVE allowlist records per-project CVE identifiers whose vulnerabilities are ignored in scan summaries; ignore_count tracks usage.
- `PRJ-R10` Deleting a project is a soft delete that sets the deleted flag and renames the project to 'name#id', freeing the original name.
- `PRJ-R11` Creating a project emits a CREATE_PROJECT event and deleting emits a DELETE_PROJECT event for audit and webhook delivery.

**Stories:**
- `PRJ-UC01` [P1] Admin creates a private project owned by a user (PRJ-R01, PRJ-R02, PRJ-R04)
  - Given a valid lowercase name and owner id, when the project is created, then it exists as private and only members can pull artifacts
  - Given a name with uppercase letters, when creation is attempted, then it is rejected
- `PRJ-UC02` [P1] Admin makes a project public so anyone can pull its images (PRJ-R03, PRJ-R06)
  - Given a project with metadata public=true, when an anonymous client pulls an artifact, then the pull succeeds without credentials
- `PRJ-UC03` [P2] Admin caps project storage and monitors quota warnings (PRJ-R07, PRJ-R08)
  - Given a project quota of 10GB, when usage crosses the soft limit, then a QUOTA_WARNING notification is emitted
- `PRJ-UC04` [P2] Admin deletes a project and reuses its name (PRJ-R10, PRJ-R11)
  - Given an existing project 'apps', when it is deleted and a new project 'apps' is created, then creation succeeds because the old one was renamed internally

## artifacts (ART) - OCI artifact storage model: project/repository/artifact/tag hierarchy, content digests, push/pull timestamps, pull counts, labels, immutability rules and index child references.
- **Repository**: repository_id, project_id, name, artifact_count, pull_count
- **Artifact**: id, repository_id, digest, media_type, manifest_media_type, artifact_type, push_time, pull_time, size, extra_attrs, annotations, references
- **Tag**: id, repository_id, artifact_id, name, push_time, pull_time, immutable
- **ImmutableRule**: id, project_id, disabled, priority, action, tag_selectors, scope_selectors
- States Tag: absent -> attached -> retagged -> deleted
- `ART-R01` Content is organized as project -> repository -> artifact -> tag; a repository belongs to exactly one project and holds artifacts of any OCI type.
- `ART-R02` An artifact is uniquely identified by its content digest; pushing identical content under a new tag reuses the existing artifact.
- `ART-R03` A tag belongs to one repository and points to exactly one artifact; pushing the same tag name with a different digest re-points the tag to the new artifact.
- `ART-R04` Pushing a tag records push_time on the tag and artifact; pulling records pull_time on both, and repository pull_count increments on pull.
- `ART-R05` Artifact media types cover images, charts and OCI artifacts such as wasm, cnab and cnai; an index artifact stores child artifact digests in references.
- `ART-R06` Deleting an artifact or tag removes the manifest-level record; underlying blobs are reclaimed later by the garbage collection job.
- `ART-R07` Immutable rules are project-scoped, carry a priority, tag selectors and scope selectors, and mark matching tags as immutable.
- `ART-R08` An immutable tag cannot be updated to point to a different artifact; retagging it is rejected.
- `ART-R09` Applying labels to an artifact fires an ARTIFACT_LABELED notification event for subscribed webhooks.
- `ART-R10` Pushing or deleting an artifact fires PUSH_ARTIFACT, DELETE_ARTIFACT, CREATE_TAG or DELETE_TAG events; pulling fires PULL_ARTIFACT.

**Stories:**
- `ART-UC01` [P1] Developer pushes an image and tags it latest (ART-R01, ART-R02, ART-R03, ART-R04)
  - Given repository 'library/nginx' in project 'apps', when image digest sha256:abc is pushed with tag latest, then an artifact and tag exist and pull_count increments on pull
- `ART-UC02` [P1] Admin protects release tags with an immutable rule (ART-R07, ART-R08)
  - Given an immutable rule matching tag 'v*', when a client pushes tag v1.0 pointing to a new digest, then the update is rejected
- `ART-UC03` [P2] Index artifact references child manifests (ART-R05)
  - Given an image index pushed for multiple platforms, when it is inspected, then its references list the child artifact digests

## scanning (SCN) - Vulnerability and SBOM scanning: scanner registration, per-artifact and scan-all executions, job status lifecycle, report aggregation, CVE summary and allowlist filtering.
- **Scanner**: id, name, vendor, type, url, auth, skip_cert_verify, disabled
- **ScanExecution**: id, trigger, status, start_time, end_time
- **ScanReport**: digest, mime_type, scanner, report, creation_time
- **CVESummary**: scan_report_id, severity, cve_count, fixable_count
- States ScanExecution: Pending -> Running -> Success | Error | Stopped
- `SCN-R01` Scanners are registered with name, vendor, endpoint URL, optional auth and TLS skip-verify flag; at least one enabled scanner is required to scan.
- `SCN-R02` A scan targets one artifact and one capability type; the default capability is vulnerability and SBOM is a second supported type.
- `SCN-R03` Scan executions move through Pending, Running, Success, Error and Stopped statuses tracked by the jobservice execution record.
- `SCN-R04` Scan-all creates one execution that iterates every artifact in scope; stopping it marks remaining work Stopped without failing completed reports.
- `SCN-R05` Scan reports are stored per artifact digest and mime type, tagged with the producing scanner vendor.
- `SCN-R06` The vulnerability summary aggregates CVE counts by severity and computes fixable counts per artifact across scanner reports.
- `SCN-R07` CVEs listed in the project CVE allowlist are excluded or flagged as ignored in vulnerability summaries.
- `SCN-R08` Scan completion, failure and stop each emit SCANNING_COMPLETED, SCANNING_FAILED or SCANNING_STOPPED notification events.
- `SCN-R09` Triggering an identical scan while one is already running for the same artifact is deduplicated so only one scan job executes.
- `SCN-R10` SBOM scans produce a software bill of materials report stored alongside vulnerability reports for the same artifact.

**Stories:**
- `SCN-UC01` [P1] Developer triggers an on-demand scan of a pushed image (SCN-R02, SCN-R03, SCN-R05)
  - Given artifact sha256:abc in project apps, when a developer requests a vulnerability scan, then an execution is created and its status transitions Pending to Running to Success
- `SCN-UC02` [P1] Admin runs scan-all after onboarding many images (SCN-R04, SCN-R08)
  - Given 50 artifacts across projects, when scan-all is triggered, then one execution scans each artifact and emits completion events per result
- `SCN-UC03` [P2] Admin allowlists a CVE to hide a false positive (SCN-R06, SCN-R07)
  - Given CVE-2024-1234 added to the project allowlist, when the vulnerability summary is computed, then that CVE is excluded from counts
- `SCN-UC04` [P3] Admin registers a second scanner vendor (SCN-R01, SCN-R05)
  - Given a new scanner endpoint, when registered and enabled, then its reports appear tagged with its vendor name

## retention (RET) - Tag retention policies: rule kinds over tags, trigger kinds (manual, schedule, event), dry-run executions and per-tag history records.
- **RetentionPolicy**: id, project_id, scope_level, trigger_kind, trigger_settings, rules, disabled
- **RetentionExecution**: id, policy_id, status, trigger, dry_run, operator, start_time, end_time
- **RetentionTask**: id, execution_id, repository, status, total, retained, deleted
- States RetentionExecution: Pending -> Running -> Success | Error | Stopped
- `RET-R01` A retention policy is scoped to a project and defines an ordered list of rules evaluated against tags in each repository.
- `RET-R02` Rule kinds include always keep, keep N latest, keep N most recently pushed, keep N most recently pulled, keep N days since push, keep N days since pull and keep none.
- `RET-R03` Rules can be combined with AND or OR algorithms; a tag retained by any OR branch or all AND branches survives evaluation.
- `RET-R04` Each rule has a tag pattern selector that decides which tags it applies to; unmatched tags follow the default retain or delete behavior.
- `RET-R05` Trigger kinds are manual, schedule with a cron expression, and event-based such as triggered after artifact push.
- `RET-R06` Running a policy creates an execution record per repository task with total, retained and deleted counters.
- `RET-R07` Dry-run executions evaluate and report what would be deleted without removing any tags or artifacts.
- `RET-R08` Deleting tags through retention emits DELETE_TAG events and records per-tag history entries with timestamps.
- `RET-R09` A disabled policy is skipped by scheduled and event triggers until re-enabled.
- `RET-R10` Scheduled policies store a next_scheduled_time computed from the cron expression and advance it after each run.

**Stories:**
- `RET-UC01` [P1] Admin keeps only the 5 most recent tags per repository (RET-R01, RET-R02, RET-R08)
  - Given a policy with keep-latest-5 rule, when it runs on a repository with 10 tags, then the 5 oldest tags are deleted and history records each deletion
- `RET-UC02` [P2] Admin schedules weekly retention cleanup (RET-R05, RET-R10)
  - Given a policy with cron trigger '0 0 * * 0', when the schedule fires, then an execution runs and next_scheduled_time advances one week
- `RET-UC03` [P2] Admin previews retention impact before enabling (RET-R07)
  - Given a dry-run execution, when it completes, then task counters show what would be deleted and no tags are removed
- `RET-UC04` [P3] Policy triggered on every artifact push (RET-R05, RET-R01)
  - Given an event-based policy, when an artifact push event fires, then the policy executes for the affected repository

## replication (REP) - Cross-registry replication policies: source and destination registries, namespace filters, schedule and manual triggers, deletion propagation, speed limits and execution tracking.
- **ReplicationPolicy**: id, name, description, creator, src_registry_id, dest_registry_id, dest_namespace, dest_namespace_replace_count, override, enabled, trigger, filters, replicate_deletion, speed_kb, copy_by_chunk, single_active_replication
- **ReplicationExecution**: id, policy_id, trigger, status, start_time, end_time
- **ReplicationResource**: resource_type, namespace, repository, tag, digest, deleted
- States ReplicationPolicy: disabled -> enabled -> disabled
- States ReplicationExecution: Pending -> Running -> Success | Error | Stopped
- `REP-R01` A replication policy copies artifacts from a source registry to a destination registry, optionally across namespaces.
- `REP-R02` dest_namespace rewrites the target namespace and dest_namespace_replace_count controls how many namespace segments are replaced.
- `REP-R03` Filters restrict which resources replicate using resource type, namespace and repository/tag pattern criteria.
- `REP-R04` Trigger kinds are manual for on-demand execution and schedule with a cron expression for recurring runs.
- `REP-R05` replicate_deletion propagates artifact deletions from source to destination when enabled; otherwise only additions and updates replicate.
- `REP-R06` override controls whether destination artifacts with the same digest are overwritten or skipped.
- `REP-R07` speed_kb throttles replication bandwidth per policy; copy_by_chunk enables chunked copying for large artifacts.
- `REP-R08` single_active_replication ensures only one execution per policy runs at a time; concurrent triggers are rejected.
- `REP-R09` Each execution records per-resource results; failures mark individual resources failed without aborting the whole run.
- `REP-R10` Replication executions move through the shared job lifecycle Pending, Running, Success, Error and Stopped.
- `REP-R11` Completed and failed replication executions emit REPLICATION notification events for subscribed webhooks.
- `REP-R12` Executing a disabled policy is rejected with a precondition error for both manual and scheduled triggers.

**Stories:**
- `REP-UC01` [P1] Admin replicates a project to a disaster-recovery registry nightly (REP-R01, REP-R04, REP-R05)
  - Given a policy from registry A to registry B with cron trigger, when the schedule fires, then artifacts replicate and deletions propagate
- `REP-UC02` [P1] Admin filters replication to one namespace (REP-R01, REP-R03)
  - Given a filter on namespace 'prod', when replication runs, then only repositories under prod are copied
- `REP-UC03` [P2] Developer triggers manual replication on demand (REP-R04, REP-R09)
  - Given a manual-trigger policy, when executed, then an execution record lists per-resource success or failure
- `REP-UC04` [P3] Admin throttles replication bandwidth (REP-R07)
  - Given speed_kb set to 1024, when artifacts copy, then transfer rate is capped at 1MB/s

## webhooks (WHK) - Webhook notification endpoints: notify types, subscribed event topics, payload formats, delivery retries and robot account notifications.
- **WebhookEndpoint**: id, project_id, name, notify_type, endpoint, event_types, payload_format, disabled, creation_time, update_time
- **NotifyPolicy**: project_id, event_type, notify_type
- **NotificationEvent**: topic, event_type, payload
- States WebhookEndpoint: enabled -> disabled -> enabled
- `WHK-R01` Webhook endpoints are defined per project or at system level and target an HTTP URL or Slack channel.
- `WHK-R02` Notify types supported are HTTP webhook and Slack; each endpoint declares which event topics it subscribes to.
- `WHK-R03` Subscribable topics include push, pull, delete artifact, quota warning and exceed, scan completed/failed/stopped, replication and tag retention.
- `WHK-R04` Payload formats are Default and CloudEvents; each endpoint selects one format for its deliveries.
- `WHK-R05` Events are published to a queue and delivered asynchronously; delivery failures are retried by the notifier.
- `WHK-R06` Project-scoped webhook endpoints only receive events for artifacts and actions inside that project.
- `WHK-R07` System-level endpoints receive events across all projects for global notification needs.
- `WHK-R08` A disabled webhook endpoint is skipped during event dispatch until re-enabled.
- `WHK-R09` Audit events record webhook endpoint changes so configuration history is traceable.

**Stories:**
- `WHK-UC01` [P1] Admin subscribes a Slack channel to scan failures (WHK-R01, WHK-R02, WHK-R03)
  - Given a Slack endpoint subscribed to SCANNING_FAILED, when a scan fails in the project, then a Slack notification is delivered
- `WHK-UC02` [P1] CI pipeline consumes push events via HTTP webhook (WHK-R04, WHK-R05)
  - Given an HTTP endpoint with CloudEvents format subscribed to PUSH_ARTIFACT, when an image is pushed, then a CloudEvents payload is POSTed to the URL
- `WHK-UC03` [P2] Admin limits webhook noise to one project (WHK-R06)
  - Given a project-scoped endpoint, when events fire in another project, then no delivery occurs

## access (ACC) - Identity and authorization: local/OIDC/LDAP users, system admin flag, project member roles, robot accounts with scoped permissions and the layered permission evaluator.
- **User**: user_id, username, email, realname, admin_flag, comment, creation_time, update_time
- **Member**: project_id, entity_id, entity_type, role_id
- **RobotAccount**: id, name, description, secret, duration, project_id, expires_at, disabled, level, permissions
- States RobotAccount: active -> expired | disabled
- `ACC-R01` Users authenticate via local database accounts or external providers such as OIDC or LDAP; a user flagged admin is a system administrator.
- `ACC-R02` Project membership assigns one role per member entity; entity types distinguish users from groups.
- `ACC-R03` Built-in project roles are projectAdmin, developer, guest, maintainer and limitedGuest with increasing privilege.
- `ACC-R04` projectAdmin manages project members and settings; developer pushes and pulls artifacts; guest and limitedGuest are read-only variants.
- `ACC-R05` Robot accounts belong to a project, carry a name, optional description, secret and duration, and can be disabled.
- `ACC-R06` A robot account expires at expires_at computed from its creation time plus duration; expired robots cannot authenticate.
- `ACC-R07` Robot accounts have a permission level (system or project) restricting which operations their token may perform.
- `ACC-R08` Group membership expands a user's effective project roles; group-based members resolve to the same role checks as user members.
- `ACC-R09` Authorization is evaluated per request by composing admin, namespace and RBAC evaluators into an allow or deny decision.
- `ACC-R10` User and robot events such as CREATE_ROBOT and DELETE_ROBOT emit notification topics for audit.

**Stories:**
- `ACC-UC01` [P1] Admin adds a developer to a project (ACC-R02, ACC-R03, ACC-R04)
  - Given user 'alice' added to project 'apps' with developer role, when she pushes an image, then the push is authorized
- `ACC-UC02` [P1] CI creates a robot account for automated pushes (ACC-R05, ACC-R06, ACC-R07)
  - Given a robot named 'ci-bot' valid for 30 days with push permission, when the token is used after expiry, then authentication fails
- `ACC-UC03` [P2] User inherits project role through group membership (ACC-R02, ACC-R08)
  - Given group 'devs' has developer role in project 'apps' and alice is in devs, when alice pulls an artifact, then access is granted
- `ACC-UC04` [P2] Admin restricts guest visibility (ACC-R03, ACC-R04)
  - Given a limitedGuest member, when listing repositories, then restricted metadata is hidden compared to a full guest

## Non-functional
- `NF01` Scan, replication and retention work is executed asynchronously by jobservice workers; the API returns an execution ID that callers poll for status.
- `NF02` Every mutating API action emits an audit event; webhook notifications are delivered asynchronously and failures are retried by the notifier.
- `NF03` Artifact content is content-addressed by digest; identical blobs are stored once and referenced by manifest digests.
- `NF04` Access decisions are evaluated per request by a permission evaluator combining admin, namespace and RBAC evaluators.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream goharbor/harbor at commit 09e7a9e4eecfe593890e86c5eac80b3e26b951e6 on branch main.
- `A02` Coverage focuses on the core API controllers and pkg managers for projects, artifacts, scanning, retention, replication, webhooks and RBAC; UI, proxy cache, P2P and GC internals are out of scope.
- `A03` Harbor persists state in PostgreSQL via beego ORM models; blobs live in the configured storage backend (S3, filesystem, Azure, GCS, Swift or OSS).

## Constraints
- **team**: goharbor maintainers and community contributors
- **deadline**: na: open-source registry with continuous releases
- **budget_monthly**: na: self-hosted open-source deployment
- **infra_allowed**: ['PostgreSQL', 'Redis/Valkey', 'S3-compatible or filesystem blob storage', 'Docker Compose via make/photon', 'Kubernetes via upstream Helm chart']
- **infra_forbidden**: ['SQLite-only persistence', 'external SaaS registry as the sole artifact backend']

## Technical plan
- **api**: Go monorepo (src/) — core portal/API in Go with beego v2, controllers under src/controller, managers under src/pkg
- **database**: PostgreSQL via beego ORM models (src/pkg)
- **queue**: Redis/Valkey (valkey-photon) backing jobservice job queue and cache
- **registry**: registry-photon (Docker distribution fork) serving the OCI distribution protocol
- **workers**: jobservice workers executing scan, retention and replication jobs; registryctl for GC
- **scanner**: trivy-adapter-photon wrapping Trivy behind a pluggable scanner interface
- **frontend**: nginx-photon serving the portal UI
- **storage**: pluggable blob backend: filesystem, S3, Azure, GCS, Swift or OSS
- `D01` Run scan, retention and replication work asynchronously in jobservice workers; APIs return execution IDs that callers poll
  - because: NF01 requires long-running jobs to be decoupled from request latency and observable via execution status
  - rejected: synchronous in-request execution of scans and retention
  - accepted_loss: clients must poll execution status instead of getting immediate results
  - revisit_when: job queue throughput becomes the bottleneck for large registries
- `D02` Store artifact content content-addressed by digest so identical blobs are written once
  - because: NF03 requires deduplication across tags and manifests
  - rejected: per-tag blob copies
  - accepted_loss: garbage collection must trace digest references before deleting blobs
  - revisit_when: GC tracing cost outweighs storage savings
- `D03` Evaluate access per request with a permission evaluator combining system admin, project and RBAC evaluators
  - because: NF04 and ACC rules require project-scoped roles (admin, maintainer, developer, guest, limited guest) enforced consistently
  - rejected: a single flat role check per endpoint
  - accepted_loss: each request pays the cost of layered evaluation
  - revisit_when: evaluation latency shows up in pull/push benchmarks
- `D04` Abstract blob storage behind a driver interface supporting filesystem, S3, Azure, GCS, Swift and OSS
  - because: deployments range from single-node to cloud object stores; upstream ships all drivers
  - rejected: filesystem-only storage
  - accepted_loss: every storage feature must be implemented per driver
  - revisit_when: a required backend lacks an upstream driver
- `D05` Default to the Trivy adapter behind a scanner interface that also supports Clair, Anchore and webhook scanners
  - because: SCN rules require pluggable scanner types with per-scanner registration and report formats
  - rejected: hard-coding a single scanner
  - accepted_loss: scanner adapters multiply integration surface
  - revisit_when: a scanner vendor drops support or a new format is needed

## Data model
- **User**: user_id, username, email, realname, admin_flag, comment, creation_time, update_time
- **Member**: project_id, entity_id, entity_type, role_id
  - project_id -> Project (many-to-one)
- **RobotAccount**: id, name, description, secret, duration, project_id, expires_at, disabled, level, permissions
  - project_id -> Project (many-to-one)
- **Project**: project_id, name, owner_id, metadata, registry_id, deleted, creation_time, update_time
  - owner_id -> User (many-to-one)
  - project_id -> Member (one-to-many)
  - project_id -> RobotAccount (one-to-many)
  - project_id -> Repository (one-to-many)
  - project_id -> ProjectMetadata (one-to-many)
  - project_id -> CVEAllowlist (one-to-many)
  - project_id -> ImmutableRule (one-to-many)
  - project_id -> RetentionPolicy (one-to-many)
  - project_id -> WebhookEndpoint (one-to-many)
  - project_id -> NotifyPolicy (one-to-many)
- **ProjectMetadata**: project_id, name, value
  - project_id -> Project (many-to-one)
- **CVEAllowlist**: project_id, cve_id, ignore_count, creation_time, update_time
  - project_id -> Project (many-to-one)
- **Quota**: ref_id, ref_type, resource, hard_limit, soft_limit
- **Repository**: repository_id, project_id, name, artifact_count, pull_count
  - project_id -> Project (many-to-one)
- **Artifact**: id, repository_id, digest, media_type, manifest_media_type, artifact_type, push_time, pull_time, size, extra_attrs, annotations, references
  - repository_id -> Repository (many-to-one)
- **Tag**: id, repository_id, artifact_id, name, push_time, pull_time, immutable
  - repository_id -> Repository (many-to-one)
  - artifact_id -> Artifact (many-to-one)
- **ImmutableRule**: id, project_id, disabled, priority, action, tag_selectors, scope_selectors
  - project_id -> Project (many-to-one)
- **Scanner**: id, name, vendor, type, url, auth, skip_cert_verify, disabled
- **ScanExecution**: id, trigger, status, start_time, end_time
- **ScanReport**: digest, mime_type, scanner, report, creation_time
  - digest -> Artifact (many-to-one)
- **CVESummary**: scan_report_id, severity, cve_count, fixable_count
  - scan_report_id -> ScanReport (many-to-one)
- **RetentionPolicy**: id, project_id, scope_level, trigger_kind, trigger_settings, rules, disabled
  - project_id -> Project (many-to-one)
- **RetentionExecution**: id, policy_id, status, trigger, dry_run, operator, start_time, end_time
  - policy_id -> RetentionPolicy (many-to-one)
- **RetentionTask**: id, execution_id, repository, status, total, retained, deleted
  - execution_id -> RetentionExecution (many-to-one)
- **ReplicationPolicy**: id, name, description, creator, src_registry_id, dest_registry_id, dest_namespace, dest_namespace_replace_count, override, enabled, trigger, filters, replicate_deletion, speed_kb, copy_by_chunk, single_active_replication
- **ReplicationExecution**: id, policy_id, trigger, status, start_time, end_time
  - policy_id -> ReplicationPolicy (many-to-one)
- **ReplicationResource**: resource_type, namespace, repository, tag, digest, deleted
- **WebhookEndpoint**: id, project_id, name, notify_type, endpoint, event_types, payload_format, disabled, creation_time, update_time
  - project_id -> Project (many-to-one)
- **NotifyPolicy**: project_id, event_type, notify_type
  - project_id -> Project (many-to-one)
- **NotificationEvent**: topic, event_type, payload

## Contracts
- Contract `registry_api` [http] artifacts -> OCI clients -> access (ART-R01, ART-R02, ART-R03, ART-R04, ART-R05, ART-R06, ART-R07, ART-R08, ART-R09, ART-R10)
  - idempotency: push/pull are content-addressed; repeating a push of the same digest is a no-op
- Contract `project_admin_api` [http] projects -> app clients (PRJ-R01, PRJ-R02, PRJ-R03, PRJ-R04, PRJ-R05, PRJ-R06, PRJ-R07, PRJ-R08, PRJ-R09, PRJ-R10, PRJ-R11)
  - idempotency: project updates are last-write-wins on named fields
- Contract `member_api` [http] access -> app clients -> projects (ACC-R01, ACC-R02, ACC-R03, ACC-R04, ACC-R05, ACC-R06, ACC-R07, ACC-R08, ACC-R09, ACC-R10)
  - idempotency: member role updates are idempotent per entity and role
- Contract `scan_jobs` [job] scanning -> artifacts -> webhooks (SCN-R01, SCN-R02, SCN-R03, SCN-R04, SCN-R05, SCN-R06, SCN-R07, SCN-R08, SCN-R09, SCN-R10)
  - idempotency: scan executions are keyed by execution ID; resubmitting the same trigger dedupes in jobservice
  - on_failure: failed scan executions are recorded with status and can be retried; the artifact keeps its last report
- Contract `retention_jobs` [job] retention -> artifacts (RET-R01, RET-R02, RET-R03, RET-R04, RET-R05, RET-R06, RET-R07, RET-R08, RET-R09, RET-R10)
  - idempotency: retention tasks are tracked per repository with total/retained/deleted counters; reruns resume safely
  - on_failure: failed executions keep status failed with partial task counts; dry-run executions never delete
- Contract `replication_jobs` [job] replication -> artifacts (REP-R01, REP-R02, REP-R03, REP-R04, REP-R05, REP-R06, REP-R07, REP-R08, REP-R09, REP-R10, REP-R11, REP-R12)
  - idempotency: replication executions are single-active per policy unless override is set; chunked copies resume by offset
  - on_failure: failed executions record status and end_time; resources already copied are skipped on retry
- Contract `webhook_notify` [event] webhooks -> webhook consumer endpoints (WHK-R01, WHK-R02, WHK-R03, WHK-R04, WHK-R05, WHK-R06, WHK-R07, WHK-R08, WHK-R09)
  - idempotency: notification events carry topic + event_type; consumers may dedupe on event identity
  - on_failure: notifier retries failed deliveries; endpoints can be disabled per project policy

---
Gate status: OK
