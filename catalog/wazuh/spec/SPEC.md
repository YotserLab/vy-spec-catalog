# Spec (generated; do not edit)

**Open-source XDR/SIEM platform whose manager enrolls and operates endpoint agents, detects threats with a ruleset, and exposes an RBAC-secured REST API.**  (size L)

**Users:** api_operator: API client authenticated by JWT whose RBAC policies allow management actions on agents, groups, cluster and security resources; api_readonly: API client whose RBAC policies only allow reading agents, groups, cluster state and security configuration; dashboard_service: wazuh-internal-client service account used by the Wazuh dashboard to call the API through the run_as login flow; authd_daemon: Local authd daemon owning the agent registry, agent keys and the enrollment token store; cluster_master: Cluster master node that owns configuration sync, agent-group distribution and the enrollment token store; cluster_worker: Cluster worker node that syncs configuration and state from the master

**Scope:** agent registration through authd, manager-side creation, enrollment tokens, groups assignment, restart, reload, upgrade and uninstall; agent groups with shared configuration files, membership rules and default group invariants; cluster master/worker membership, encrypted control channel, integrity-checked file sync and distributed API routing; RBAC users, roles, policies, security rules, JWT tokens, token blacklists and the run_as login flow; vulnerability detector feed lifecycle, package inventory scans and on-demand scan requests

**Out of scope:** the wazuh-engine C detection engine internals and alert rule evaluation; wazuh-indexer (OpenSearch fork) internals, index templates and alert indexing pipeline details; agent-side daemons (agentd, syscheckd, remoted) and their local behavior; the Wazuh dashboard frontend and indexer-side plugin code; SCA benchmark content, MITRE dataset curation and ruleset XML authoring; logcollector, rootcheck, active-response command execution and other wodles (AWS, Azure, GCloud, Docker); authentication of the API beyond JWT issuance and RBAC evaluation (TLS, reverse proxies)

## agents (AGT) - Agent lifecycle managed through the authd daemon, manager-side registration, enrollment tokens, chunked operational tasks and RBAC-filtered reads.
- **Agent**: id, name, ip, internal_key, version, status, connection_status, groups, manager_host, date_add, date_modified
- **EnrollmentToken**: id, address, port, prefix, expires, max_uses, uses, revoked, credential, description
- **AgentTask**: task_id, type, agent_ids, status, created_at
- States Agent: enrolled -> active -> disconnected -> removed
- States EnrollmentToken: active -> revoked | expired | purged
- States AgentTask: queued -> running -> completed | failed
- `AGT-R01` An agent ID is a positive integer not greater than 99999999 and is exposed zero-padded to at least three digits.
- `AGT-R02` Creating an agent requires agent:create; a forced creation that may replace agents additionally requires agent:delete over every agent.
- `AGT-R03` Agent registration is delegated to the authd daemon over its local socket; a duplicate name or IP is rejected unless force options allow replacement.
- `AGT-R04` The agent key is the base64 encoding of the agent id, name, IP and internal key, and reading it requires agent:read_secrets.
- `AGT-R05` Deleting an agent removes it through authd; purging additionally deletes its key from the credential store.
- `AGT-R06` Agent deletion is refused while authd is not running, while the ID's previous owner still has pending indexer deletions, or when too many deletions are pending.
- `AGT-R07` Restart, reload, upgrade and uninstall requests create chunked tasks per agent and report affected and failed items individually.
- `AGT-R08` Upgrading agents to a version higher than the manager's is refused unless force is set.
- `AGT-R09` On-demand vulnerability scan requests accept disconnected agents but reject agents with a known version below v5.0.0 and nonexistent ones.
- `AGT-R10` Agent lists are served from indexer inventory data; the internal key field is omitted unless a permitted caller explicitly selects it.
- `AGT-R11` Agents whose group field is null are reported as having no group.
- `AGT-R12` Enrollment tokens are minted, listed, revoked and purged only on the master node; a worker node answers with a worker-node error.
- `AGT-R13` Reads of secrets-bearing fields can be masked; writing a masked secret back keeps the stored value, and an ambiguous mask refuses the update.
- `AGT-R14` Restart or reload scoped to a group first expands the group into its member agents, then creates tasks for them.
- `AGT-R15` Agent fields, statuses and summaries are filtered by the caller's RBAC policies before being returned.

**Stories:**
- `AGT-UC01` [P1] Operator enrolls agents through manager-side creation or an enrollment token (AGT-R02, AGT-R03, AGT-R04, AGT-R12)
  - Given an operator with agent:create, when they create an agent with name and IP, then authd registers it and returns its ID and key
  - Given a worker node, when an operator tries to mint an enrollment token there, then the request fails with a worker-node error
  - Given an agent created with force while another agent holds the name, when the force options allow replacement and the caller holds agent:delete over every agent, then the old agent is replaced
- `AGT-UC02` [P1] Operator deletes or purges agents and handles indexer backlog (AGT-R05, AGT-R06)
  - Given registered agents, when the operator deletes them, then authd removes them and pending indexer deletions are tracked
  - Given too many pending deletions, when the operator deletes another agent, then the request fails and the agent is left untouched
  - Given authd stopped, when the operator deletes an agent, then the operation fails with an internal error
- `AGT-UC03` [P2] Operator restarts, reloads, upgrades or uninstalls groups of agents (AGT-R07, AGT-R08, AGT-R14)
  - Given a set of agents, when the operator restarts them, then chunked tasks are created and each agent is reported as affected or failed
  - Given a target version above the manager's, when upgrading without force, then the request is refused
  - Given a group, when restarting by group, then tasks are created for every member agent
- `AGT-UC04` [P2] Operator triggers an on-demand vulnerability scan for selected agents (AGT-R09, AGT-R15)
  - Given agents in different states, when the operator scans them, then active and disconnected agents are scanned while pre-v5.0 agents fail with a version error
  - Given an agent outside the caller's RBAC scope, when the operator scans it, then it is filtered out of the results
- `AGT-UC05` [P3] Read-only caller inspects agents without secrets (AGT-R04, AGT-R10, AGT-R11)
  - Given a readonly caller, when they list agents, then internal keys are omitted and statuses and groups are returned
  - Given a caller without agent:read_secrets, when they request an agent key, then the request is forbidden

## agent-groups (GRP) - Agent groups with shared configuration directories, membership assignment rules, the protected default group and masked-secret-safe file uploads.
- **AgentGroup**: id, config_dir, agent_count, files
- **GroupConfigFile**: group_id, file_name, content, checksum
- **GroupMembership**: agent_id, group_id, position
- States AgentGroup: created -> synced -> deleted
- States GroupConfigFile: uploaded -> synced -> deleted
- `GRP-R01` Group IDs are validated on creation; the reserved name default cannot be created and an existing group cannot be recreated.
- `GRP-R02` Creating a group atomically materializes a shared directory seeded from the default agent.conf template.
- `GRP-R03` The default group cannot be deleted; deleting another group removes it from every agent assignment.
- `GRP-R04` Removing an agent from its only non-default group reassigns it to default; removing it from default while it is its only group is refused.
- `GRP-R05` Assigning agents to a group requires group:modify_assignments on the target group and agent:modify_group on each agent.
- `GRP-R06` With replace enabled, agents are moved to the target group and lose membership in the listed or all other groups.
- `GRP-R07` Group configuration files hold XML agent.conf content and are validated before being stored.
- `GRP-R08` A masked credential in an uploaded group file keeps the value stored in the group's current file; an ambiguous mask refuses the whole update.
- `GRP-R09` Each group keeps a shared configuration directory that the manager syncs to every member agent.
- `GRP-R10` Group files can be listed and downloaded per group, with an option to return the raw file.
- `GRP-R11` Group listings include the assigned agent count and the names of the group's configuration files.
- `GRP-R12` Membership changes invalidate cached registry data so subsequent reads observe the new assignments.

**Stories:**
- `GRP-UC01` [P1] Operator creates a group, assigns agents and ships shared configuration (GRP-R01, GRP-R02, GRP-R05, GRP-R09)
  - Given an operator with group creation rights, when they create a group, then a shared directory seeded from the agent.conf template appears atomically
  - Given agents and a target group, when the operator assigns them, then each agent gains membership and receives the group's shared configuration
  - Given a caller lacking agent:modify_group on one agent, when assigning a batch, then that agent is reported as failed and the rest succeed
- `GRP-UC02` [P1] Operator manages group configuration files without leaking secrets (GRP-R07, GRP-R08, GRP-R10)
  - Given a group file served with masked credentials, when the operator uploads it back unchanged, then the stored credential values are preserved
  - Given an upload whose mask matches no stored value unambiguously, when it is applied, then the update is refused
  - Given a caller without group:read, when downloading a group file, then the request is forbidden
- `GRP-UC03` [P2] Operator removes agents from groups respecting default-group invariants (GRP-R03, GRP-R04, GRP-R06)
  - Given an agent in a single custom group, when it is removed from that group, then it is reassigned to default
  - Given an agent whose only group is default, when it is removed from default, then the request fails
  - Given agents in several groups, when assigned with replace, then they keep only the target group
- `GRP-UC04` [P3] Operator deletes groups and cleans up assignments (GRP-R03, GRP-R12)
  - Given agents assigned to a group, when the group is deleted, then the assignment is removed from every agent
  - Given the default group, when deletion is attempted, then it is refused

## cluster (CLU) - Wazuh cluster with a master node owning configuration and stores, worker nodes syncing through an encrypted control channel, integrity checks and distributed API routing.
- **ClusterNode**: node_id, name, ip, node_type, status, version, files_status
- **ClusterConfig**: component, configuration, status
- **ClusterSyncTask**: sync_type, files, checksums, status
- States ClusterNode: connected -> disconnected -> reconnected
- States ClusterSyncTask: integrity_check -> file_transfer -> applied | failed
- `CLU-R01` Only the master node mints, lists, revokes and purges enrollment tokens; a worker node answers with a worker-node error.
- `CLU-R02` A node joins the cluster through a hello handshake authenticated by the cluster key and its node certificate.
- `CLU-R03` The master pushes configuration to workers over an encrypted control channel with per-session keys derived from the cluster key.
- `CLU-R04` Before pushing files the master collects integrity checksums from workers and sends only the files that differ.
- `CLU-R05` Workers accept only file classes the master is allowed to push; agent-groups files are the worker-receivable set.
- `CLU-R06` Cluster healthcheck and node status endpoints aggregate per-node daemon state and file-sync status.
- `CLU-R07` Distributed API calls are routed to the node owning the resource; without wait_for_complete they return a request id for polling.
- `CLU-R08` Cluster configuration changes are validated before being applied, and workers reload their daemons after syncing files.
- `CLU-R09` In a cluster the master's vulnerability-detection enabled setting governs every worker node.
- `CLU-R10` Manager restart and reload can be issued per node or across the whole cluster as chunked tasks.
- `CLU-R11` Worker nodes forward distributed API requests that need master state back through the cluster channel.

**Stories:**
- `CLU-UC01` [P1] Operators form a cluster and keep node configuration in sync (CLU-R02, CLU-R03, CLU-R04, CLU-R05)
  - Given a worker with valid cluster credentials, when it connects to the master, then the hello handshake establishes an encrypted session
  - Given files changed on the master, when sync runs, then only differing files are pushed after checksum comparison
  - Given a file class workers may not receive, when the master tries to push it, then the transfer is refused
- `CLU-UC02` [P1] Operator monitors cluster health and node status (CLU-R06, CLU-R07)
  - Given a running cluster, when the operator calls healthcheck, then per-node status and file integrity are aggregated
  - Given an async distributed call, when wait_for_complete is not set, then a request id is returned for later polling
- `CLU-UC03` [P2] Operator updates cluster configuration safely (CLU-R08, CLU-R09, CLU-R10)
  - Given a proposed configuration, when the operator validates it cluster-wide, then invalid files are reported before any node applies them
  - Given a synced configuration, when workers finish applying it, then their daemons reload
  - Given the master's vulnerability-detection flag changed, when sync completes, then every worker follows the master's value
- `CLU-UC04` [P2] Dashboard service issues API calls that span cluster nodes (CLU-R07, CLU-R11)
  - Given a request targeting a worker-owned resource, when distributed, then it executes on that node
  - Given a request needing master state issued on a worker, when distributed, then it is forwarded through the cluster channel
- `CLU-UC05` [P3] Operator manages enrollment tokens cluster-wide (CLU-R01)
  - Given a worker node, when an operator mints a token there, then the request fails with a worker-node error
  - Given the master node, when tokens are listed or revoked, then the shared store answers

## rbac (RBK) - Role-based access control with users, roles, policies and security rules stored in SQLite, JWT tokens with blacklist-based revocation and the run_as login flow.
- **RbacUser**: id, username, password_hash, allow_run_as, created_at
- **RbacRole**: id, name, created_at
- **RbacPolicy**: id, name, policy, created_at
- **SecurityRule**: id, name, rule, created_at
- **TokenBlacklistEntry**: scope, nbf_invalid_until
- States RbacUser: active -> deleted
- States RbacRole: active -> deleted
- States TokenBlacklistEntry: active -> expired
- `RBK-R01` API authentication issues JWT tokens whose validity is checked against user, role, run_as and run_as-context blacklist timestamps.
- `RBK-R02` User passwords must be 12 to 64 printable ASCII characters containing at least one letter and one digit.
- `RBK-R03` Reserved users with id up to 99 can only be modified by another reserved user logged in without run_as.
- `RBK-R04` Changing a user's password or deleting a user invalidates every token issued to that user.
- `RBK-R05` Enabling a user's run_as flag, or resetting the password of an account whose run_as flag is on, requires security:update over every role.
- `RBK-R06` A policy grants or denies listed actions on listed resources; the effect must be allow or deny and both lists must be non-empty catalog references.
- `RBK-R07` Security rules only support the operators AND, OR and NOT and the functions MATCH, MATCH$, FIND and FIND$ with non-empty operands.
- `RBK-R08` Roles link users to policies and rules; effective permissions are the union of linked roles evaluated against the request resource.
- `RBK-R09` The run_as login resolves the caller's security rules into roles for the target user, and the issued token carries a hash of the authorization context.
- `RBK-R10` Logging out with a run_as token revokes only tokens sharing that authorization context, not the account's other sessions.
- `RBK-R11` The system ships default roles administrator, readonly, users_admin, agents_readonly, agents_admin, cluster_readonly, cluster_admin and wazuh_indexer_admin.
- `RBK-R12` Default users wazuh and wazuh-internal-client ship without passwords; credentials are injected or generated at install time.
- `RBK-R13` Deleting a role, policy, rule or user removes its links so no dangling permissions remain.

**Stories:**
- `RBK-UC01` [P1] Operator creates users and assigns roles with policies (RBK-R02, RBK-R06, RBK-R08, RBK-R11)
  - Given an operator with security:create, when they create a user with a compliant password and link a role, then the user can authenticate and receives the role's permissions
  - Given a password shorter than 12 characters or without a letter and digit, when creating a user, then validation fails
  - Given a policy naming an action outside the API catalog, when it is stored, then validation rejects it
- `RBK-UC02` [P1] User authenticates and manages token lifetime (RBK-R01, RBK-R04)
  - Given valid credentials, when the user authenticates, then a JWT is issued that RBAC decorators evaluate per request
  - Given a password change, when it completes, then all previously issued tokens for that user stop validating
  - Given an administrator revoking tokens, when the blacklist is written, then tokens issued before the timestamp are rejected
- `RBK-UC03` [P2] Dashboard service logs in on behalf of an indexer user via run_as (RBK-R09, RBK-R10)
  - Given wazuh-internal-client with allow_run_as, when it calls the run_as login with the user's security rules, then a token scoped to the resolved roles and context hash is issued
  - Given that run_as token, when the user logs out, then only tokens of the same authorization context are revoked
- `RBK-UC04` [P2] Operator hardens privileged accounts against takeover (RBK-R03, RBK-R05)
  - Given a non-reserved operator, when they try to reset a reserved user's password, then the request is refused
  - Given an operator enabling run_as on an account, when they lack security:update over every role, then the change is refused
- `RBK-UC05` [P3] Operator authors security rules for dynamic role resolution (RBK-R07)
  - Given a rule body using only AND, OR, NOT, MATCH, MATCH$, FIND and FIND$, when stored, then it is accepted
  - Given a rule with an unknown operator or empty operand, when stored, then validation rejects it

## vulnerability-detector (VDT) - Vulnerability scanner module that maintains a CTI vulnerability feed, syncs per-agent package inventory and runs scheduled and on-demand scans writing findings to the indexer.
- **VulnerabilityFeed**: offset, status, last_successful_update, feed_complete
- **PackageInventory**: agent_id, packages, sync_state
- **VulnerabilityFinding**: cve_id, agent_id, severity, package, status
- States VulnerabilityFeed: updating -> ready | failed -> updating
- States VulnerabilityFinding: detected -> fixed | mitigated
- `VDT-R01` The vulnerability scanner runs under modulesd when vulnerability-detection is enabled; feed-update-interval defaults to 60m and a zero interval is rejected.
- `VDT-R02` The CTI feed is downloaded through the content manager, validated and committed atomically; a feed is usable for scans only after its completion sentinel is written.
- `VDT-R03` Feed readiness, offset and last successful update are exposed through the scanner status endpoint.
- `VDT-R04` Each agent's package inventory is collected and synced to the manager as the input for vulnerability matching.
- `VDT-R05` On-demand scans are requested per agent through the engine HTTP interface; agents without package inventory produce no scan work.
- `VDT-R06` The manager API rejects scan requests for agents with a known version below v5.0.0, for nonexistent agents and for agents outside the caller's RBAC scope.
- `VDT-R07` Scan findings are written to the indexer so alerting rules can consume them like any other alert source.
- `VDT-R08` In a cluster the master's vulnerability-detection enabled value applies to every worker node.
- `VDT-R09` Indexer reads during scans use configurable pageSize between 1 and 10000 and numSlices between 1 and 32.

**Stories:**
- `VDT-UC01` [P1] System keeps the vulnerability feed updated and scans agent inventories (VDT-R01, VDT-R02, VDT-R04, VDT-R07)
  - Given the scanner enabled with a 60m feed interval, when the content manager publishes a new feed, then it is downloaded, validated and atomically committed before scans use it
  - Given synced package inventories, when a scan runs, then matching CVEs are written to the indexer as findings
  - Given a feed download interrupted mid-commit, when scans run, then they keep using the last complete feed
- `VDT-UC02` [P1] Operator triggers an on-demand scan for selected agents (VDT-R05, VDT-R06)
  - Given agents with package inventory, when the operator requests a scan, then the request is forwarded through the engine HTTP interface per agent
  - Given an agent below v5.0.0 or outside the caller's RBAC scope, when scanned, then it is reported as failed or filtered
- `VDT-UC03` [P2] Operator inspects feed status and scan configuration (VDT-R03, VDT-R09)
  - Given the scanner running, when the status endpoint is queried, then feed readiness, offset and last successful update are reported
  - Given pageSize or numSlices outside their bounds, when the configuration is validated, then it is rejected
- `VDT-UC04` [P3] Cluster inherits the master's vulnerability detection policy (VDT-R08)
  - Given a cluster where the master enables vulnerability detection, when workers sync, then every node runs the scanner regardless of its local setting

## Non-functional
- `NF01` Agent IDs are positive integers up to 99999999 and are exposed zero-padded to at least three digits.
- `NF02` Secrets (agent keys, enrollment token credentials, masked config values) are returned only to callers holding the matching read_secrets action.
- `NF03` RBAC data lives in a local SQLite database and token revocation is enforced through not-before invalidation timestamps.
- `NF04` Distributed API calls may run asynchronously; without wait_for_complete the API returns a request id for later polling.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream wazuh/wazuh at commit 90ef0bcb4ab07ec9ed2ea401b7d6c322e6521b39 on branch main, version 5.1.0-alpha0.
- `A02` The vulnerability scanner is described at its module contract level; C++ orchestration internals are summarized, not exhaustively specified.
- `A03` Indexer-side alert and inventory storage is described only through the manager-facing contracts that consume it.

## Constraints
- **team**: na: upstream open-source project maintained by the Wazuh community; no fixed delivery team
- **deadline**: na: rolling upstream releases on main; no project deadline
- **budget_monthly**: na: open-source project without a project budget
- **infra_allowed**: ['self-hosted Linux servers, bare metal or VMs', 'Docker-based deployment of manager, indexer and dashboard', 'single-node manager or master/worker cluster']
- **infra_forbidden**: ['serverless-only hosting without a persistent agent registry']

## Technical plan
- **manager_daemons**: wazuh-manager C daemons (authd, cluster, remoted, wazuh-db, modulesd)
- **api_layer**: Python 3 framework/wazuh/core business layer + aiohttp REST API under api/
- **rbac_store**: rbac.db SQLite via SQLAlchemy (wazuh.rbac.orm)
- **agent_data**: wazuh-db global.db for agent registry plus on-disk group config directories
- **indexer**: wazuh-indexer (OpenSearch fork) for alerts and package inventory
- **cluster_sync**: master-push encrypted file sync with checksums over the cluster control channel
- **vulnerability**: vulnerability_scanner module plus CTI content feed with atomic offset commits
- `D01` Keep the data plane in C daemons and implement the REST/RBAC layer in Python
  - because: Agent-facing throughput (authd, remoted, wazuh-db) needs C performance while API orchestration benefits from Python; upstream already ships this split
  - rejected: Rewriting the whole manager in a single language
  - accepted_loss: Two runtimes must be packaged and versioned together
  - revisit_when: The C/Python boundary becomes the dominant maintenance cost
- `D02` Cluster sync pushes whole configuration files with checksums instead of a transactional store
  - because: Agent-group config is file-based on disk; checksum diffing keeps sync idempotent and resumable (CLU-R04)
  - rejected: A centralized replicated database for cluster state
  - accepted_loss: Sync is eventually consistent and file-granular
  - revisit_when: Cross-node transactional guarantees become a requirement
- `D03` Persist RBAC users, roles, policies and token blacklists in a local SQLite rbac.db
  - because: NF03 requires zero external database dependencies for a self-hosted manager
  - rejected: External SQL database or directory service for RBAC
  - accepted_loss: Single-writer SQLite limits horizontal scaling of the auth path
  - revisit_when: Multi-manager write scaling outgrows SQLite
- `D04` Vulnerability detection consumes a CTI content feed committed atomically with an offset
  - because: The offset plus completion sentinel makes interrupted feed downloads safe and reproducible (VDT-R02)
  - rejected: Streaming feed entries directly into scans
  - accepted_loss: Scans only start after the whole feed is committed
  - revisit_when: Feed size makes atomic commit impractical

## Data model
- **Agent**: id: integer, name: string, ip: string, internal_key: string, version: string, status: enum, connection_status: enum, groups: list, manager_host: string, date_add: timestamp, date_modified: timestamp
  - groups -> AgentGroup (many-to-many)
  - agent_ids -> AgentTask (one-to-many)
  - agent_id -> PackageInventory (one-to-one)
  - agent_id -> VulnerabilityFinding (one-to-many)
- **EnrollmentToken**: id: integer, address: string, port: integer, prefix: string, expires: timestamp, max_uses: integer, uses: integer, revoked: boolean, credential: string, description: string
- **AgentTask**: task_id: string, type: enum, agent_ids: list, status: enum, created_at: timestamp
  - agent_ids -> Agent (many-to-many)
- **AgentGroup**: id: string, config_dir: string, agent_count: integer, files: list
  - group_id -> GroupConfigFile (one-to-many)
  - group_id -> GroupMembership (one-to-many)
- **GroupConfigFile**: group_id: string, file_name: string, content: string, checksum: string
  - group_id -> AgentGroup (many-to-one)
- **GroupMembership**: agent_id: integer, group_id: string, position: integer
  - agent_id -> Agent (many-to-one)
  - group_id -> AgentGroup (many-to-one)
- **ClusterNode**: node_id: string, name: string, ip: string, node_type: enum, status: enum, version: string, files_status: enum
  - node_id -> ClusterSyncTask (one-to-many)
- **ClusterConfig**: component: string, configuration: json, status: enum
- **ClusterSyncTask**: sync_type: enum, files: list, checksums: json, status: enum
- **RbacUser**: id: integer, username: string, password_hash: string, allow_run_as: boolean, created_at: timestamp
  - scope -> TokenBlacklistEntry (one-to-many)
- **RbacRole**: id: integer, name: string, created_at: timestamp
- **RbacPolicy**: id: integer, name: string, policy: json, created_at: timestamp
- **SecurityRule**: id: integer, name: string, rule: string, created_at: timestamp
- **TokenBlacklistEntry**: scope: string, nbf_invalid_until: timestamp
  - scope -> RbacUser (many-to-one)
- **VulnerabilityFeed**: offset: integer, status: enum, last_successful_update: timestamp, feed_complete: boolean
- **PackageInventory**: agent_id: integer, packages: json, sync_state: enum
  - agent_id -> Agent (many-to-one)
- **VulnerabilityFinding**: cve_id: string, agent_id: integer, severity: enum, package: string, status: enum
  - agent_id -> Agent (many-to-one)

## Contracts
- Contract `manager-api` [http] agents -> wazuh-dashboard -> api-client (AGT-R02, AGT-R07, AGT-R10, AGT-R15)
  - idempotency: GET reads are idempotent; mutations that fan out create chunked AgentTask rows reported per item (AGT-R07, NF04)
- Contract `rbac-api` [http] rbac -> wazuh-dashboard -> api-client (RBK-R01, RBK-R04, RBK-R08, RBK-R09)
  - idempotency: JWT issuance and run_as login are non-idempotent; token invalidation is enforced via not-before timestamps (RBK-R01, RBK-R04)
- Contract `agent-enrollment` [http] agents -> wazuh-agent (AGT-R03, AGT-R12, CLU-R01)
  - idempotency: Enrollment tokens carry max_uses and expiry; replayed use beyond limits is refused (AGT-R03)
- Contract `agent-task-queue` [queue] agents -> wazuh-agent (AGT-R07, AGT-R14, CLU-R10)
  - idempotency: Tasks are chunked per agent with individual success/failure reporting; re-issue creates new tasks (AGT-R07)
  - on_failure: Failed items are reported individually in the response; no automatic retry is guaranteed
- Contract `cluster-control-channel` [event] cluster -> cluster-worker (CLU-R02, CLU-R03, CLU-R04, CLU-R05)
  - idempotency: File pushes are checksum-diffed so replays converge to the same state (CLU-R04)
  - on_failure: Sync tasks record status and retry on the next push cycle; workers reload daemons after syncing (CLU-R08)
- Contract `group-config-sync` [http] agent-groups -> wazuh-agent (GRP-R07, GRP-R09, GRP-R10, CLU-R05)
  - idempotency: Group files are content-addressed by checksum; identical re-syncs are no-ops (GRP-R09)
- Contract `vulnerability-scan` [job] vulnerability-detector -> wazuh-agent (VDT-R02, VDT-R05, VDT-R06, AGT-R09)
  - idempotency: On-demand scans are queued per agent; agents without inventory produce no work (VDT-R05)
  - on_failure: Scan failures surface through agent task status; feed commits are atomic so partial feeds never scan (VDT-R02)
- Contract `indexer-writes` [http] agents -> wazuh-indexer (AGT-R06, AGT-R10, VDT-R04, VDT-R07)
  - idempotency: Inventory and alert writes are upserts keyed by agent id; deletions are tracked until the indexer confirms (AGT-R06, AGT-R10)

---
Gate status: OK
