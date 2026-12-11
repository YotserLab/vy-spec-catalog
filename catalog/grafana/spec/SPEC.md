# Spec (generated; do not edit)

**Observability platform for building dashboards over datasources, managing alert rules and notifications, and organizing teams and organizations.**  (size M)

**Users:** viewer: Organization member with the Viewer role who reads dashboards, queries datasources and acknowledges alerts; editor: Organization member with the Editor role who creates and edits dashboards, folders, alert rules, contact points and datasources; org_admin: Organization member with the Admin role who manages org users, teams, org settings and all org content; instance_admin: Grafana server administrator who manages users, organizations, server settings and global quotas; provisioner: File-based provisioning system that creates and owns dashboards, folders, datasources, alert rules, contact points and notification policies from config files; snapshot_visitor: Unauthenticated visitor who opens a shared snapshot link or deletes it with the delete key

**Scope:** dashboard and folder create, read, update, delete, move and version history with optimistic concurrency; dashboard snapshots with public keys, expiry and external snapshot services; datasource CRUD, encrypted secrets, default flag, health checks and file provisioning lifecycle; unified alerting rules with evaluation states, notification policies, contact points, mute timings and silences; organizations, org membership roles, teams, team membership and the last-admin invariant

**Out of scope:** user authentication mechanisms (login, OAuth, SAML, LDAP bind) and session management; plugin SDK, plugin backend protocol and individual datasource plugin implementations; frontend rendering, dashboard scene model and React application behavior; Explore, query editors, panels library UI and dashboard sharing beyond snapshots; Enterprise RBAC fine-grained permissions, reporting, on-call, incidents and assertions; Public dashboards, rendering service and PDF/image export pipelines; Cloud-specific provisioning (k8s API, Terraform provider, Grafana Cloud sync)

## dashboards (DSH) - Dashboard and folder lifecycle with validation, optimistic versioning, permissions, quotas, file provisioning and version history.
- **Dashboard**: id, uid, org_id, title, version, folder_uid, is_folder, plugin_id, api_version, data, deleted, created_by, updated_by
- **Folder**: uid, org_id, title, parent_uid, fullpath, has_acl, managed_by
- **DashboardVersion**: dashboard_id, version, data, message, restored_from
- **DashboardProvisioning**: dashboard_id, name, external_id, checksum
- States Dashboard: active -> soft_deleted -> restored
- States Folder: active -> deleted
- `DSH-R01` Dashboard title is required, trimmed and limited to 5000 characters; a save message is limited to 500 characters.
- `DSH-R02` A non-empty dashboard UID must be a valid short UID within the allowed length; an empty UID on update inherits the stored one.
- `DSH-R03` A folder cannot have a parent folder; the reserved root folder titled General cannot be created.
- `DSH-R04` A dashboard refresh interval must be empty or auto or at least the configured minimum refresh interval.
- `DSH-R05` When a save supplies both id and uid that resolve to different dashboards, the save fails with a same-UID conflict.
- `DSH-R06` When the submitted version differs from the stored version and overwrite is not set, the save fails with a version mismatch; with overwrite the stored version is adopted.
- `DSH-R07` Updating a plugin-managed dashboard requires the overwrite flag.
- `DSH-R08` A dashboard provisioned by file provisioning cannot be saved or deleted through the API.
- `DSH-R09` Creating a dashboard requires create permission on the target folder scope; updating requires write permission on the dashboard UID scope.
- `DSH-R10` Moving a dashboard to a different folder additionally requires create permission on the destination folder.
- `DSH-R11` Changing a resource between folder and dashboard type is rejected.
- `DSH-R12` Every save that carries a message records a new dashboard version; restoring a version creates a new version whose message references the restored version.
- `DSH-R13` Deleting a dashboard sets a deleted timestamp; it can be restored until purged.
- `DSH-R14` Dashboard count per organization is limited by configured quotas.

**Stories:**
- `DSH-UC01` [P1] Editor creates a dashboard in a folder and later edits it (DSH-R01, DSH-R02, DSH-R09)
  - Given an editor with create permission on the folder, when they save a new dashboard with title and uid, then the dashboard is stored with version 1
  - Given a viewer role, when they attempt the same save, then the request is forbidden
- `DSH-UC02` [P1] Two editors edit the same dashboard concurrently (DSH-R06, DSH-R05)
  - Given a dashboard at version 3, when an editor saves with version 2 without overwrite, then the save fails with a version mismatch
  - Given the same stale save with overwrite set, when it succeeds, then the stored version is adopted and the write proceeds
- `DSH-UC03` [P2] Editor restores an earlier dashboard version (DSH-R12, DSH-R13)
  - Given version history, when the editor restores version 2, then a new version is created marked as restored from version 2
  - Given a deleted dashboard, when it is restored, then the deleted timestamp is cleared and content returns
- `DSH-UC04` [P2] Provisioned dashboards stay read-only through the API (DSH-R08)
  - Given a dashboard managed by file provisioning, when an editor tries to update it via API, then the save is rejected
  - Given the provisioning file changes, when provisioning runs, then the dashboard is updated by the provisioner instead
- `DSH-UC05` [P3] Dashboard validation rejects malformed input (DSH-R01, DSH-R02, DSH-R03, DSH-R04, DSH-R11)
  - Given an empty title, when saving, then validation fails with title empty
  - Given a folder payload with a parent folder, when saving, then validation fails
  - Given a refresh interval below the minimum, when saving, then validation fails with refresh interval too short

## snapshots (SNP) - Dashboard snapshots that freeze dashboard JSON under a random key, support public unauthenticated access, expiry-based cleanup and external snapshot services.
- **DashboardSnapshot**: id, name, key, delete_key, org_id, user_id, external, external_url, external_delete_url, expires, dashboard_encrypted, dashboard
- States DashboardSnapshot: created -> readable -> expired -> deleted
- `SNP-R01` A snapshot stores an encrypted copy of the dashboard JSON and decrypts it only when read.
- `SNP-R02` A local snapshot without an explicit key receives a random 32-character key and a separate random delete key.
- `SNP-R03` Expiry is expressed in seconds from creation; a non-positive expiry defaults to 50 years.
- `SNP-R04` Reading a snapshot whose expires timestamp is in the past returns not found, and a cleanup job deletes expired snapshot rows.
- `SNP-R05` Creating a snapshot requires snapshots create permission plus read permission on the source dashboard, unless snapshot public mode is enabled.
- `SNP-R06` In snapshot public mode, create, read and delete by key work without authentication; the delete key, distinct from the read key, authorizes deletion.
- `SNP-R07` External snapshots upload the dashboard to a configured external snapshot service and store its external URL and delete URL instead of local encrypted data.
- `SNP-R08` Snapshot sharing options expose whether snapshots and external snapshots are enabled to clients.

**Stories:**
- `SNP-UC01` [P1] Editor shares a frozen copy of a dashboard publicly (SNP-R02, SNP-R05, SNP-R06)
  - Given snapshot public mode enabled, when anyone posts a snapshot, then a snapshot with key and deleteKey is returned without authentication
  - Given the snapshot key, when an anonymous user fetches it, then the frozen dashboard JSON is returned
  - Given the deleteKey, when the creator deletes by it, then the snapshot is removed
- `SNP-UC02` [P2] Authenticated user creates a private snapshot (SNP-R01, SNP-R05)
  - Given a user with snapshots:create and dashboards:read on the dashboard, when they create a snapshot, then the dashboard JSON is stored encrypted
  - Given a user without dashboards:read on the source, when they create a snapshot, then the request is forbidden
- `SNP-UC03` [P2] Expired snapshots disappear automatically (SNP-R03, SNP-R04)
  - Given a snapshot created with expiry 60 seconds, when 61 seconds pass, then fetching it returns not found
  - Given expired rows accumulate, when the cleanup job runs, then expired snapshots are deleted from storage
- `SNP-UC04` [P3] Organization uses an external snapshot service (SNP-R07)
  - Given external snapshots enabled, when a snapshot is created, then the dashboard is uploaded to the external service and external URLs are stored

## datasources (DAT) - Datasource CRUD with encrypted secrets, single default per org, name validation, health checks, file provisioning upsert and stale-resource deletion.
- **DataSource**: id, uid, org_id, name, type, access, url, is_default, json_data, secure_json_data, read_only, basic_auth, basic_auth_user, database, with_credentials
- States DataSource: created -> updated -> deleted | provisioned -> pruned
- `DAT-R01` The first datasource created in an organization automatically becomes the default.
- `DAT-R02` Setting a datasource as default clears the default flag on every other datasource in the same organization.
- `DAT-R03` Secure JSON data fields are encrypted before storage and are never returned by read APIs.
- `DAT-R04` An omitted secureJsonData on update preserves the previously stored secrets; provided fields overwrite them.
- `DAT-R05` Datasource name is required to be at most the configured maximum length, and URL is limited to a maximum length.
- `DAT-R06` When name is empty on creation, a name is generated from the datasource type with numeric suffixes until unique within the org.
- `DAT-R07` Provisioned datasources are marked read-only and cannot be modified or deleted through the API.
- `DAT-R08` File provisioning upserts datasources by org and name, creates missing ones and updates existing ones.
- `DAT-R09` Provisioned datasources absent from all config files are deleted at the end of provisioning, unless listed under deleteDatasources handling.
- `DAT-R10` Creating a datasource requires create permission on the datasource scope; updating requires write and deleting requires delete permission.
- `DAT-R11` Queries through the datasource proxy inherit the caller's query permission on the datasource.
- `DAT-R12` Health checks execute the datasource plugin's check path against the stored configuration and report status to the caller.

**Stories:**
- `DAT-UC01` [P1] Editor adds a Prometheus datasource with credentials (DAT-R01, DAT-R03, DAT-R05, DAT-R10)
  - Given no datasources in the org, when the editor creates one, then it becomes the default automatically
  - Given secureJsonData with a password, when the datasource is read back, then the secret is not present in the response
- `DAT-UC02` [P1] Provisioner manages datasources from config files (DAT-R07, DAT-R08, DAT-R09)
  - Given a datasources provisioning file, when provisioning runs, then matching datasources are created or updated and marked read-only
  - Given a previously provisioned datasource removed from config, when provisioning runs, then it is deleted
  - Given a read-only datasource, when an editor tries to update it via API, then the update is rejected
- `DAT-UC03` [P2] Editor updates datasource settings without resubmitting secrets (DAT-R04)
  - Given a stored password, when an update omits secureJsonData, then the stored secret is preserved
  - Given an update providing a new password field, when saved, then that field is replaced and others kept
- `DAT-UC04` [P2] Only one default datasource per org (DAT-R02)
  - Given datasource A is default, when datasource B is set default, then A loses the flag and B becomes default
- `DAT-UC05` [P3] Viewer queries a datasource through the proxy (DAT-R11, DAT-R12)
  - Given a viewer with query permission, when they run a query or health check, then the proxy forwards it to the plugin
  - Given a user without query permission, when they query the datasource, then the request is forbidden

## alerting (ALT) - Unified alerting rules with evaluation states and optimistic locking, file provisioning provenance, notification policies routing to contact points, mute timings and silences.
- **AlertRule**: uid, org_id, title, condition, data, folder_uid, rule_group, rule_group_index, interval_seconds, version, record, for_duration, keep_firing_for, no_data_state, exec_err_state, missing_series_evals_to_resolve, labels, annotations, is_paused, provenance
- **AlertState**: cache_id, state, state_reason, active_at, resolved_at, last_evaluation_time, value
- **NotificationPolicy**: routes, group_by, group_wait, group_interval, repeat_interval
- **ContactPoint**: name, type, settings, secure_settings
- **MuteTiming**: name, time_intervals
- **Silence**: matchers, starts_at, ends_at, created_by
- States AlertState: normal -> pending -> alerting -> recovering -> normal | error | nodata
- States AlertRule: active -> paused -> active
- `ALT-R01` An alert rule requires a non-empty title, at least one query or expression, a valid org and a condition that references the rule data.
- `ALT-R02` A rule interval must be positive and an exact multiple of the scheduler base interval.
- `ALT-R03` The for and keep_firing_for durations cannot be negative.
- `ALT-R04` missing_series_evals_to_resolve must be greater than zero when set; states missing from evaluations resolve after the configured count, defaulting to two intervals.
- `ALT-R05` User-supplied alert labels cannot use system-reserved label names.
- `ALT-R06` A recording rule requires a record metric name that is a valid Prometheus metric name; alert rules require valid no_data_state and exec_err_state values.
- `ALT-R07` A panel ID cannot be set on a rule without a dashboard UID.
- `ALT-R08` Rule updates use optimistic locking on the version field; a version mismatch fails the update.
- `ALT-R09` Rules cannot be stored in folders managed by an external repository sync.
- `ALT-R10` Query outcomes map to states per rule configuration: no data maps to Alerting, NoData, OK or KeepLast and evaluation errors map to Alerting or Error.
- `ALT-R11` An alerting state absent from an evaluation resolves only after its missing-eval count; Error and NoData states resolve after a single missing evaluation.
- `ALT-R12` File-provisioned rules cannot be modified through the API, and every rule tracks provenance as api, file or converted_prometheus.
- `ALT-R13` Notification policies form a route tree whose matchers select alerts and whose routes carry group_by, group_wait, group_interval and repeat_interval before reaching a contact point.
- `ALT-R14` Silences suppress alerts whose labels match the silence matchers inside the silence time window; mute timings provide reusable named time intervals.
- `ALT-R15` Contact point settings are split into plain settings and encrypted secure settings that are never returned by read APIs.

**Stories:**
- `ALT-UC01` [P1] Editor creates a Grafana-managed alert rule on a datasource query (ALT-R01, ALT-R02, ALT-R03, ALT-R05, ALT-R06, ALT-R07)
  - Given a valid query and condition, when the editor saves the rule, then it is stored under the folder with a rule group assignment
  - Given a negative for duration, when saving, then validation fails
  - Given a panel ID without dashboard UID, when saving, then validation fails
- `ALT-UC02` [P1] Alert fires, resolves and notifies through a policy route (ALT-R10, ALT-R11, ALT-R13)
  - Given a rule whose query returns firing data, when evaluation runs, then alert instances enter alerting state and notify via the matching route
  - Given the series disappears, when evaluations continue, then the state resolves after the configured missing-eval count
  - Given a route with group_interval, when multiple alerts match, then notifications are grouped accordingly
- `ALT-UC03` [P2] Operator silences a noisy alert during maintenance (ALT-R14)
  - Given an active alert, when a silence matching its labels is created for a window, then notifications for it are suppressed during the window
  - Given a silence outside its time window or with non-matching labels, when evaluated, then the alert notifies normally
- `ALT-UC04` [P2] File provisioning owns alert rules read-only (ALT-R12, ALT-R09)
  - Given a rule provisioned from a file, when an editor tries to update it via API, then the update is rejected
  - Given a rule in a Git-Sync-managed folder, when creating a rule there, then storage is rejected
- `ALT-UC05` [P3] Contact point credentials stay secret (ALT-R15)
  - Given a webhook contact point with an auth token, when it is read back, then the token is absent or masked in secure settings
  - Given an update omitting secure settings, when saved, then stored secrets are preserved

## orgs (ORG) - Organizations with role-based membership, teams with member/admin permissions, externally synced entities and the invariant that an org always keeps at least one admin.
- **Organization**: id, name, address
- **OrgUser**: org_id, user_id, role
- **Team**: uid, org_id, name, is_provisioned
- **TeamMember**: team_id, user_id, permission, external
- States Organization: created -> active -> deleted
- States OrgUser: member -> role_changed -> removed
- States Team: active -> updated -> deleted
- States TeamMember: active -> removed
- `ORG-R01` Every organization user holds exactly one role of Viewer, Editor or Admin.
- `ORG-R02` Creating an organization with a member makes that member the first Admin.
- `ORG-R03` An organization must always retain at least one Admin; removing or demoting the last Admin is rejected.
- `ORG-R04` Organization names must be unique.
- `ORG-R05` Deleting an organization removes all of its users, teams, dashboards, datasources, folders and alert rules in one transaction.
- `ORG-R06` A user can belong to multiple organizations and switches the active organization context per request.
- `ORG-R07` Teams have exactly two member permissions, Member and Admin, scoped to the organization.
- `ORG-R08` A user cannot be added to the same team twice.
- `ORG-R09` Teams and memberships synced from external systems are marked provisioned and cannot be renamed, deleted or have memberships edited through the API.
- `ORG-R10` Externally synced org users cannot have their org role changed through the API.
- `ORG-R11` A folder can be owned by a team, granting that team's members the folder permissions.
- `ORG-R12` The instance admin role can access and administer every organization, while org roles are confined to their own organization.

**Stories:**
- `ORG-UC01` [P1] Instance admin creates an organization for a customer (ORG-R02, ORG-R04)
  - Given a new org name, when created with a member, then the member becomes Admin and the org is usable
  - Given an existing org name, when creating again, then the request fails
- `ORG-UC02` [P1] Org admin manages membership without orphaning the org (ORG-R01, ORG-R03)
  - Given a single-admin org, when the admin tries to demote themselves, then the change is rejected
  - Given two admins, when one is demoted to Editor, then the org still has an admin
- `ORG-UC03` [P2] Org admin organizes users into teams (ORG-R07, ORG-R08)
  - Given org members, when the admin creates a team and adds members with Admin permission, then members can be listed with their permission
  - Given a user already in the team, when adding again, then the request fails as already added
- `ORG-UC04` [P2] Externally synced teams stay read-only (ORG-R09, ORG-R10)
  - Given a provisioned team, when an admin tries to rename or delete it, then the request fails
  - Given an externally synced org user, when an admin tries to change their role, then the request fails
- `ORG-UC05` [P3] Instance admin deletes an organization (ORG-R05)
  - Given an org with dashboards and users, when deleted, then all org-scoped resources are removed atomically

## Non-functional
- `NF01` Dashboards, folders, datasources, teams and alert rules are scoped per organization and identified by UIDs unique within that organization.
- `NF02` Datasource secret fields are encrypted before storage and are never returned in API responses; reads return only decrypted values to internal consumers.
- `NF03` Alert rule evaluation intervals must be positive exact multiples of the configured scheduler base interval.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream grafana/grafana at commit 2f56c3c8b2832f1a3f049feea0c6631bdf90e8dc on branch main, version 13.4.0-pre.
- `A02` Enterprise-only features (fine-grained RBAC, reporting, on-call) are excluded; the basic org role model is described.
- `A03` Alert delivery mechanics are described at the unified alerting service contract level; embedded Alertmanager internals are out of scope.

## Constraints
- **team**: Grafana Labs core maintainers plus open-source community contributors
- **deadline**: na: upstream follows a rolling release cadence with no fixed deadline
- **budget_monthly**: na: open-source project without a hosting budget
- **infra_allowed**: ['single Go binary serving the API and embedded React frontend', 'PostgreSQL, MySQL or SQLite as the SQL metadata database', 'YAML file provisioning directories under conf/provisioning']
- **infra_forbidden**: ['Elasticsearch or OpenSearch as the metadata store', 'Kafka']

## Technical plan
- **backend**: Go, single binary serving the HTTP API (net/http based routing)
- **frontend**: React + TypeScript SPA built into embedded static assets
- **database**: SQL metadata store: PostgreSQL, MySQL or SQLite
- **cache**: in-process caching plus optional Redis-compatible remote cache
- **alerting**: unified alerting service with an embedded Alertmanager-compatible notifier
- **config**: YAML file provisioning directories (conf/provisioning) synced on interval
- `D01` Unified alerting service evaluates all rule types through one pipeline and routes notifications via notification policies and contact points
  - because: a single evaluation and notification model replaces per-datasource alert engines and simplifies silences, mute timings and state handling
  - rejected: keeping separate legacy alerting engines per datasource
  - accepted_loss: migration effort and removal of legacy alert features during the transition
  - revisit_when: na: settled upstream architecture since Grafana 8
- `D02` File-based provisioning owns dashboards, folders, datasources, alert rules, contact points and notification policies from YAML config files
  - because: provisioned resources are reproducible and GitOps-friendly, marked read-only and deleted when absent from config
  - rejected: API-only management for every deployment
  - accepted_loss: provisioned resources cannot be mutated or deleted through the API
  - revisit_when: when an operator needs per-resource drift between files and the API
- `D03` Datasource query implementations live behind the plugin SDK boundary
  - because: plugin isolation lets third parties add datasources without touching core, while the core keeps proxying, permissions and secret handling
  - rejected: built-in query implementations for every datasource type in core
  - accepted_loss: plugin versioning and SDK compatibility burden
  - revisit_when: na: stable plugin contract in production for years
- `D04` Ship as one Go binary embedding the frontend assets
  - because: a single artifact simplifies installation and upgrades; PostgreSQL is optional for scale
  - rejected: separating frontend and backend deployments as required components
  - accepted_loss: larger binary size and monolithic process
  - revisit_when: when horizontal scaling demands splitting read and write paths

## Data model
- **Dashboard**: id, uid, org_id, title, version, folder_uid, is_folder, plugin_id, api_version, data, deleted, created_by, updated_by
  - folder_uid -> Folder (many-to-one)
  - org_id -> Organization (many-to-one)
  - dashboard_id -> DashboardVersion (one-to-many)
  - dashboard_id -> DashboardProvisioning (one-to-one)
- **Folder**: uid, org_id, title, parent_uid, fullpath, has_acl, managed_by
  - org_id -> Organization (many-to-one)
  - parent_uid -> Folder (many-to-one)
- **DashboardVersion**: dashboard_id, version, data, message, restored_from
  - dashboard_id -> Dashboard (many-to-one)
- **DashboardProvisioning**: dashboard_id, name, external_id, checksum
  - dashboard_id -> Dashboard (many-to-one)
- **DashboardSnapshot**: id, name, key, delete_key, org_id, user_id, external, external_url, external_delete_url, expires, dashboard_encrypted, dashboard
  - org_id -> Organization (many-to-one)
- **DataSource**: id, uid, org_id, name, type, access, url, is_default, json_data, secure_json_data, read_only, basic_auth, basic_auth_user, database, with_credentials
  - org_id -> Organization (many-to-one)
- **AlertRule**: uid, org_id, title, condition, data, folder_uid, rule_group, rule_group_index, interval_seconds, version, record, for_duration, keep_firing_for, no_data_state, exec_err_state, missing_series_evals_to_resolve, labels, annotations, is_paused, provenance
  - org_id -> Organization (many-to-one)
  - folder_uid -> Folder (many-to-one)
  - cache_id -> AlertState (one-to-many)
- **AlertState**: cache_id, state, state_reason, active_at, resolved_at, last_evaluation_time, value
  - cache_id -> AlertRule (many-to-one)
- **NotificationPolicy**: routes, group_by, group_wait, group_interval, repeat_interval
- **ContactPoint**: name, type, settings, secure_settings
- **MuteTiming**: name, time_intervals
- **Silence**: matchers, starts_at, ends_at, created_by
- **Organization**: id, name, address
- **OrgUser**: org_id, user_id, role
  - org_id -> Organization (many-to-one)
- **Team**: uid, org_id, name, is_provisioned
  - org_id -> Organization (many-to-one)
- **TeamMember**: team_id, user_id, permission, external
  - team_id -> Team (many-to-one)

## Contracts
- Contract `provisioning_sync` [job] file provisioner -> dashboards -> datasources -> alerting (DSH-R08, DAT-R08, DAT-R09, ALT-R12)
  - idempotency: each run upserts by stable identity (org plus name/UID) and deletes provisioned resources absent from files
  - on_failure: a failed sync logs the error and leaves the last successfully synced state in place
- Contract `datasource_proxy` [http] datasources -> Prometheus -> Loki -> Elasticsearch -> Graphite -> InfluxDB (DAT-R11, DAT-R12)
  - idempotency: queries are read-only; health checks run the plugin check path without mutating stored config
- Contract `notification_dispatch` [http] alerting -> PagerDuty -> Slack -> SMTP email (ALT-R13, ALT-R15)
  - idempotency: notification policies deduplicate and group alerts via group_wait, group_interval and repeat_interval
- Contract `snapshot_service` [http] snapshots -> external snapshot service (SNP-R04, SNP-R07)
  - idempotency: external snapshot upload stores returned external and delete URLs; reads return not found after expiry

---
Gate status: OK
