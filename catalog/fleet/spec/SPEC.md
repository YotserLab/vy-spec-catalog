# Spec (generated; do not edit)

**Fleet is an open-source device management platform where administrators enroll hosts via osquery agents and MDM, evaluate policies, organize devices into teams and issue commands.**  (size L)

**Users:** admin: Global administrator who can manage all teams, users, hosts, policies and MDM commands; maintainer: Global or team maintainer who manages hosts, policies, labels and most configuration for their scope; observer: Read-only global or team role that can view hosts, policies and reports; technician: Premium global or team role allowed to run MDM commands and scripts on hosts; device: Enrolled host agent (osquery/orbit/Fleet Desktop) that reports inventory and executes queued commands

**Scope:** host enrollment via team or global enroll secrets, host identity (UUID, osquery host id), computed online/offline/new/missing status and device inventory; policies: dynamic osquery queries and patch checks with per-host pass/fail results, host counts and failure automations; teams (fleets): named groups of hosts and users with roles, enroll secrets and reserved names; labels: manual and dynamic host labels with query-based or host-vitals membership; MDM commands: queued per-host commands across Apple MDM, Windows and Android with status tracking and pagination; access: global and per-team roles, premium role gating, SSO and SCIM, sessions and invites

**Out of scope:** software installer/vulnerability management details, maintained apps catalog and package manager specifics; frontend UI behavior, reporting/chart internals and live query engine mechanics; MDM profile authoring details (configuration profiles, cert templates, VPP) beyond command queueing; billing and license enforcement internals beyond role gating; orbit agent implementation, osquery fork details and platform-specific agent code

## hosts (HST) - Enrolled devices with unique identity, team assignment, computed online status and osquery/MDM inventory.
- **Host**: id, uuid, osquery_host_id, hostname, platform, os_name, os_version, build, team_id, seen_time, detail_updated_at, label_updated_at, policy_updated_at, last_enrolled_at, last_mdm_checked_in_at, refetch_requested, primary_ip, public_ip, memory, uptime, software, users
- **EnrollSecret**: secret, team_id, created_at
- `HST-R01` A host is identified by a unique UUID and a unique osquery host id used as the request context key.
- `HST-R02` Enrollment requires presenting a valid enroll secret; a team-scoped secret enrolls the host into that team, a global secret leaves it unassigned.
- `HST-R03` At most 50 enroll secrets may exist per team or globally.
- `HST-R04` Desktop host status is online when seen_time is within the smaller of distributed interval and TLS refresh interval plus a buffer, otherwise offline; new applies within a recent-creation window.
- `HST-R05` Mobile platforms (ios, ipados, tvos, android) derive status from the freshest of last_mdm_checked_in_at and label_updated_at within the mobile online window.
- `HST-R06` A host stores platform, OS name and version, build, hardware, network interfaces, uptime, memory and disk space reported by the agent.
- `HST-R07` A host belongs to at most one team; hosts without a team appear under the Unassigned pseudo-team.
- `HST-R08` Host details (software, users, hardware) are refreshed by osquery detail queries; the refetch_requested flag triggers re-collection.
- `HST-R09` Software inventory and logged-in users are ingested from agent-reported query results.
- `HST-R10` Deleting a host removes the host record and its associated inventory and policy results.

**Stories:**
- `HST-UC01` [P1] Enroll a new device with a team secret (HST-R01, HST-R02, HST-R07)
  - Given a valid team enroll secret, when an agent enrolls, then a host is created assigned to that team with a unique UUID
  - Given an invalid or spent secret, when enrolling, then the enrollment is rejected
- `HST-UC02` [P1] Track device online status (HST-R04, HST-R05)
  - Given a desktop host whose agent stopped reporting beyond the interval, when status is computed, then it shows offline
  - Given a mobile device that checked in via MDM recently, when status is computed, then it shows online
- `HST-UC03` [P2] Refresh host inventory on demand (HST-R08, HST-R09)
  - Given a host with refetch_requested set, when the agent next checks in, then detail queries re-run and software and users are updated

## policies (POL) - Compliance policies as osquery queries or patch checks evaluated per host, with pass/fail results, host counts and failure automations.
- **Policy**: id, name, query, description, resolution, critical, platform, type, team_id, passing_host_count, failing_host_count, host_count_updated_at, install_software_id, run_script_id, patch_software_title_id, resend_profile_uuid, automation_type
- **PolicyResult**: host_id, policy_id, passes
- `POL-R01` A policy has a name, an osquery SQL query, optional description and resolution text, a critical flag and an optional platform restriction.
- `POL-R02` A dynamic policy requires a non-empty query; a patch policy has type patch and requires a team.
- `POL-R03` The platform field accepts only windows, linux, darwin or chrome, comma-separated.
- `POL-R04` Each host gets a stored pass/fail result per policy; the policy maintains passing_host_count and failing_host_count.
- `POL-R05` When a host fails a policy it may trigger at most one automation: software install, script run, configuration profile resend, calendar event, conditional access or webhook/ticket.
- `POL-R06` Patch policies check the installed version of a Fleet-maintained app and support patch_when_closed, notify_before_patching, patch_deadline and force_patch, which are rejected on non-patch policies.
- `POL-R07` Global policies apply to all hosts; team policies apply only to hosts of that team.
- `POL-R08` Invalid queries or empty queries on dynamic policies are rejected at creation and update.
- `POL-R09` Failing policies can notify external systems through webhooks and tickets.
- `POL-R10` The critical flag marks a policy as high impact for reporting and alerting.

**Stories:**
- `POL-UC01` [P1] Create a compliance policy and evaluate hosts (POL-R01, POL-R02, POL-R04, POL-R08)
  - Given a valid osquery query scoped to a platform, when the policy is saved, then hosts matching the platform are evaluated and pass/fail results stored
  - Given an empty query on a dynamic policy, when saving, then validation fails
- `POL-UC02` [P1] Auto-remediate a failing host (POL-R05, POL-R09)
  - Given a team policy with a script automation, when a host fails it, then the script is queued for that host and a notification may be sent
  - Given a policy with two automations configured, when evaluated, then only the highest priority automation applies
- `POL-UC03` [P2] Track patch compliance for a maintained app (POL-R02, POL-R06)
  - Given a patch policy on a team, when the app version is below required, then the host fails and patch options like force_patch apply

## teams (TEM) - Teams (fleets) grouping hosts and users with roles, enroll secrets, policies and labels.
- **Team**: id, name, description, config, created_at, user_count, host_count
- **TeamUser**: user_id, team_id, role
- **EnrollSecret**: secret, team_id, created_at
- `TEM-R01` A team requires a name of at most 255 characters, unique case-insensitively after NFC normalization.
- `TEM-R02` Reserved names (No team, All teams, Unassigned, All fleets in any case) cannot be used for a team.
- `TEM-R03` A team has an optional description and a config holding agent options such as distributed_interval and enroll secrets.
- `TEM-R04` Users can hold a role on a team; valid team roles are admin, maintainer, observer, observer_plus, technician and gitops.
- `TEM-R05` Roles observer_plus, technician and gitops are premium and require a premium or trial license.
- `TEM-R06` A team can hold enroll secrets that enroll hosts directly into the team; at most 50 secrets per team or globally.
- `TEM-R07` A team aggregates user_count and host_count for display.
- `TEM-R08` The pseudo-teams All teams and No team (Unassigned) are reserved for filtering and cannot be created.
- `TEM-R09` Team-scoped policies, labels and scripts apply only to the team's hosts.

**Stories:**
- `TEM-UC01` [P1] Create a team and enroll hosts into it (TEM-R01, TEM-R02, TEM-R06, TEM-R09)
  - Given a unique non-reserved name, when a team is created with an enroll secret, then agents using that secret join the team
  - Given a reserved name, when creating a team, then validation fails
- `TEM-UC02` [P1] Assign users with roles to a team (TEM-R04, TEM-R05)
  - Given a team, when a user is added with role maintainer, then the user manages that team's hosts and policies
  - Given a free license, when assigning a premium role like technician, then it is rejected
- `TEM-UC03` [P2] Rename a team keeping uniqueness (TEM-R01, TEM-R02)
  - Given an existing team, when renamed to a case-variant of another team, then the update is rejected as a duplicate

## labels (LBL) - Labels for grouping hosts, either dynamic (query or host-vitals criteria) or manual.
- **Label**: id, name, description, query, criteria, platform, label_type, label_membership_type, host_count, team_id, author_id
- `LBL-R01` A label has a name, optional description, optional osquery query, optional platform restriction and an optional team scope.
- `LBL-R02` label_type is regular (user-created, modifiable) or built-in (provided by Fleet, not modifiable).
- `LBL-R03` label_membership_type is dynamic (membership computed from the query or criteria) or manual.
- `LBL-R04` Dynamic labels re-evaluate membership when host details or vitals change.
- `LBL-R05` Host-vitals labels store a JSON criteria payload matched against host vitals such as disk space.
- `LBL-R06` Built-in labels cannot be modified or deleted by users.
- `LBL-R07` Manual label membership is edited by adding or removing hosts explicitly.
- `LBL-R08` A label exposes host_count derived from current membership.

**Stories:**
- `LBL-UC01` [P1] Create a dynamic label for a host group (LBL-R01, LBL-R03, LBL-R04)
  - Given a label with an osquery query, when hosts report matching results, then they become members automatically
- `LBL-UC02` [P2] Manually label a set of hosts (LBL-R03, LBL-R07, LBL-R08)
  - Given a manual label, when hosts are added and removed explicitly, then membership and host_count update accordingly
- `LBL-UC03` [P3] Label hosts by disk space vitals (LBL-R05, LBL-R04)
  - Given a host-vitals label with a low-disk criteria, when a host's disk drops below the threshold, then it joins the label

## mdm-commands (MDM) - Queued device management commands targeting hosts across Apple MDM, Windows and Android, with status tracking and bounded pagination.
- **MDMCommand**: host_uuid, command_uuid, request_type, status, hostname, command_status, updated_at, team_id, name
- `MDM-R01` A command targets one host by UUID, carries a unique command UUID, a request type (the command name) and an optional human-readable name.
- `MDM-R02` Device-reported status is one of acknowledged, error or not_now; Fleet computes a filtered status of pending, ran or failed.
- `MDM-R03` Commands are delivered when the device checks in via its MDM channel (Apple MDM, Windows management, Android AMAPI) and results update updated_at.
- `MDM-R04` Issuing or viewing commands requires authorization over the host's team.
- `MDM-R05` Command listing is paginated with a default of 10 per page, a maximum of 1000 per page and a maximum page depth of 100; cursor pagination via after is supported.
- `MDM-R06` Commands can be filtered by host identifier, request type and command status.
- `MDM-R07` Command results are retained per retention class and old results are cleaned up.
- `MDM-R08` Certain command types are restricted to premium roles such as technician.

**Stories:**
- `MDM-UC01` [P1] Lock a lost device remotely (MDM-R01, MDM-R03, MDM-R04)
  - Given a maintainer authorized on the host's team, when a lock command is queued, then the device receives it on next check-in and reports ran or failed
- `MDM-UC02` [P1] Audit pending commands across the fleet (MDM-R05, MDM-R06)
  - Given many queued commands, when listing with status pending, then results are paginated within the page bounds
- `MDM-UC03` [P2] Track command outcome per device (MDM-R02, MDM-R07)
  - Given an executed command, when the device reports its result, then status becomes ran or failed and updated_at is set

## access (ACC) - User accounts with global and per-team roles, premium role gating, SSO/SCIM provisioning, sessions and invites.
- **User**: id, name, email, global_role, api_only, sso_enabled, team_roles
- **TeamUser**: user_id, team_id, role
- **Session**: user_id, token, expires_at
- `ACC-R01` Every user must have either a global role or at least one valid team role.
- `ACC-R02` Valid roles are admin, maintainer, observer, observer_plus, technician and gitops, usable globally or per team.
- `ACC-R03` Roles observer_plus, technician and gitops are premium and rejected without a premium or trial license.
- `ACC-R04` Authorization is enforced server-side through authz policies scoped by team; hiding UI elements is not the enforcement point.
- `ACC-R05` Users can authenticate interactively or via SSO; SCIM provisioning manages user lifecycle from an identity provider.
- `ACC-R06` A global admin role grants access across all teams; team roles restrict access to that team only.
- `ACC-R07` New users are onboarded through invites that create accounts with assigned roles.
- `ACC-R08` License tiers are free, premium and trial; premium-only features and roles check the tier server-side.
- `ACC-R09` Sessions carry tokens with expiration; logging out revokes the session.

**Stories:**
- `ACC-UC01` [P1] Invite a team-scoped maintainer (ACC-R01, ACC-R02, ACC-R07)
  - Given an invite for a user with team role maintainer, when accepted, then the user can manage that team's hosts but not other teams
- `ACC-UC02` [P1] Enforce premium role gating (ACC-R03, ACC-R08)
  - Given a free-tier server, when assigning the technician role, then the assignment is rejected
  - Given a premium license, when assigning technician, then the user can issue MDM commands
- `ACC-UC03` [P2] Provision users via SSO and SCIM (ACC-R05, ACC-R06)
  - Given SCIM provisioning enabled, when the IdP pushes a user, then the account is created with mapped roles

## Non-functional
- `NF01` Host status is computed from timestamps (seen_time, last_mdm_checked_in_at, label_updated_at) against configured intervals, never stored as a mutable field.
- `NF02` Every user-facing resource carries team scoping; authorization is enforced server-side via authz policies, not only hidden in the UI.
- `NF03` MDM command list endpoints are paginated with bounded per_page (max 1000) and page depth (max 100) to prevent unbounded scans.
- `NF04` License tiers (free, premium, trial) gate premium roles and features server-side.
- `NF05` Policy pass/fail results are stored per host per policy and aggregated into passing_host_count and failing_host_count.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream fleetdm/fleet at commit e8662b70b20c7e8f2e21fbc892aca74d44f0c035 on branch main.
- `A02` Coverage is partial; only the Go server core (server/fleet, server/service, server/datastore) was extracted; frontend, agent and enterprise-only modules are excluded.
- `A03` The default branch is main and contains the real product code; no misleading branch issue was found.
- `A04` Roles marked premium assume a premium/trial license; exact license check internals were not fully traced.

## Constraints
- **team**: Fleet (fleetdm) engineering team, open-source with premium tiers
- **deadline**: na: continuous open-source releases on main
- **budget_monthly**: na: open-source project; premium licensing is a commercial concern outside this spec
- **infra_allowed**: ['MySQL', 'PostgreSQL', 'SQLite', 'Redis', 'S3-compatible storage']
- **infra_forbidden**: ['Kafka', 'Elasticsearch']

## Technical plan
- **server**: Go HTTP API (server/fleet) with osquery TLS enrollment and result endpoints
- **database**: MySQL, PostgreSQL or SQLite via ent/sql; Redis for caching and live queries
- **agents**: osquery/orbit agents reporting inventory; MDM channels (Apple MDM, Windows, Android AMAPI)
- **frontend**: React SPA console (out of scope)
- `D01` Queue MDM commands per host and deliver them on device check-in instead of pushing
  - because: devices are intermittently connected; the pending/ran/failed status machine (MDM-R02) fits check-in delivery
  - rejected: persistent push sockets to every enrolled device
  - accepted_loss: command latency is bounded by the device check-in interval
  - revisit_when: check-in latency becomes the dominant complaint
- `D02` Store policy results per host and recompute counts on detail refresh
  - because: POL-R04 keeps pass/fail results queryable per host and per policy
  - rejected: recomputing results on every read
  - accepted_loss: results can be briefly stale between refreshes
  - revisit_when: staleness causes incorrect automation triggers
- `D03` Derive host online status from seen_time and check-in timestamps with platform-specific windows
  - because: HST-R04/HST-R05 handle desktop and mobile connectivity models differently without heartbeats
  - rejected: a dedicated heartbeat protocol
  - accepted_loss: status is approximate near window boundaries
  - revisit_when: false offline/online flapping is reported
- `D04` Enforce authorization server-side through authz policies scoped by team
  - because: ACC-R04 requires server-side enforcement; UI hiding is not the enforcement point
  - rejected: frontend-only role checks
  - accepted_loss: every endpoint must declare its policy
  - revisit_when: policy coverage gaps appear in audits

## Data model
- **User**: id, name, email, global_role, api_only, sso_enabled, team_roles
- **TeamUser**: user_id, team_id, role
  - user_id -> User (many-to-one)
  - team_id -> Team (many-to-one)
- **Session**: user_id, token, expires_at
  - user_id -> User (many-to-one)
- **Host**: id, uuid, osquery_host_id, hostname, platform, os_name, os_version, build, team_id, seen_time, detail_updated_at, label_updated_at, policy_updated_at, last_enrolled_at, last_mdm_checked_in_at, refetch_requested, primary_ip, public_ip, memory, uptime, software, users
  - team_id -> Team (many-to-one)
- **EnrollSecret**: secret, team_id, created_at
  - team_id -> Team (many-to-one)
- **Label**: id, name, description, query, criteria, platform, label_type, label_membership_type, host_count, team_id, author_id
  - team_id -> Team (many-to-one)
  - author_id -> User (many-to-one)
- **MDMCommand**: host_uuid, command_uuid, request_type, status, hostname, command_status, updated_at, team_id, name
  - host_uuid -> Host (many-to-one)
- **Policy**: id, name, query, description, resolution, critical, platform, type, team_id, passing_host_count, failing_host_count, host_count_updated_at, install_software_id, run_script_id, patch_software_title_id, resend_profile_uuid, automation_type
  - team_id -> Team (many-to-one)
- **PolicyResult**: host_id, policy_id, passes
  - host_id -> Host (many-to-one)
  - policy_id -> Policy (many-to-one)
- **Team**: id, name, description, config, created_at, user_count, host_count

## Contracts
- Contract `agent_enrollment` [http] hosts -> Fleet agents (osquery/orbit/Fleet Desktop) (HST-R01, HST-R02, HST-R03, TEM-R06)
  - idempotency: enroll secrets are single-purpose tokens; re-enrollment updates the same host UUID
- Contract `osquery_results_ingest` [http] hosts -> policies -> labels (HST-R08, HST-R09, LBL-R04, POL-R04)
  - idempotency: query results are keyed by host and request ID; refetch_requested triggers re-collection
- Contract `mdm_command_queue` [queue] mdm-commands -> Apple MDM -> Windows management -> Android AMAPI (MDM-R01, MDM-R02, MDM-R03, MDM-R04, MDM-R08)
  - idempotency: each command carries a unique command UUID; device reports acknowledged/error/not_now once
  - on_failure: device-reported error/not_now statuses are stored; results retained per retention class and cleaned up (MDM-R07)
- Contract `policy_automation` [job] policies -> mdm-commands -> Fleet script/software runners (POL-R04, POL-R05, POL-R06, POL-R09)
  - idempotency: each failing host triggers at most one automation per policy evaluation
  - on_failure: automation failures are logged; policy pass/fail counts are still updated
- Contract `policy_notifications` [event] policies -> Webhook receivers -> Ticketing systems (POL-R07, POL-R09, POL-R10)
  - idempotency: notifications fire on failing-policy transitions, not per evaluation
  - on_failure: webhook delivery is retried by the notifier; failure does not roll back the stored policy result (POL-R09)

---
Gate status: OK
