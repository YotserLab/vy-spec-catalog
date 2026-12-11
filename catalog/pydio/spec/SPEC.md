# Spec (generated; do not edit)

**Self-hosted file sharing platform where members store files in personal spaces, collaborate in cells and expose content through public share links.**  (size L)

**Users:** admin: Organization administrator managing identities, workspaces, policies and shares; member: Standard user storing files in personal spaces and participating in cells and links; guest: Anonymous or external visitor accessing shared content through public link hashes; hidden_identity: Internal identity auto-created per share link to represent anonymous link visitors

**Scope:** identity management with users, groups, roles, profiles and JWT/OIDC or password authentication; workspaces as access containers scoped ADMIN, ROOM (cell) or LINK; public share links with password, expiration, download limits and target-user restrictions; cells (shared rooms) with member ACLs and optional access end dates; file tree nodes with UUID/path addressing, recycle bin, content versions and metadata; audit logging of administrative, identity, workspace, cell, link and node actions

**Out of scope:** web frontend internals (GUI components and screens); OIDC/OAuth provider internals (Hydra) beyond the token contract; collaborative editing integrations (Collabora/WOPI) details; search engine and thumbnail pipeline internals beyond async job behavior; storage driver implementation details beyond the provider abstraction

## identity-access (IDN) - Users, groups, roles and profiles with JWT/OIDC authentication and password binding that feed the permission model.
- **User**: uuid, login, groupPath, attributes, roles, policies, isGroup
- **Role**: uuid, label, policies, bitmask flags
- `IDN-R01` Every API call is authenticated by a JWT verified against configured identity providers (OIDC/OAuth2 or LDAP mapping); the core issues no session cookies.
- `IDN-R02` Login with login/password is validated by BindUser against the stored password hash; the password field is write-only and never returned.
- `IDN-R03` Users and groups share one identity model distinguished by isGroup; users live under a group path.
- `IDN-R04` Authorization derives from roles attached to the user or inherited from groups, merged into per-node ACL bitmasks (read, write, deny, policy, quota, lock).
- `IDN-R05` Profiles (admin, standard, shared, anon) are stored as a user attribute and referenced by resource policies; new workspaces default to READ for standard and WRITE for admin profiles.
- `IDN-R06` A password change flagged by the pass_change lock requires a different password and clears the lock on success.
- `IDN-R07` Each created user automatically receives a self WRITE policy so it can edit its own profile.
- `IDN-R08` Every public share link gets a dedicated hidden user representing anonymous visitors; the hidden user never authenticates interactively.
- `IDN-R09` Creating a user auto-creates missing parent groups and applies default policies to them.
- `IDN-R10` Bulk or group user deletion is executed by a scheduled background action that removes identity data.
- `IDN-R11` Passwords are stored hashed and are never readable back through any API response.

**Stories:**
- `IDN-UC01` [P1] Admin creates a user account with login and initial password (IDN-R03, IDN-R07, IDN-R09)
  - Given an admin session, when a user is created under a new group path, then missing parent groups are created with default policies
  - Given a created user, when it edits its own profile, then the self WRITE policy allows the update
- `IDN-UC02` [P1] Member authenticates with login/password or OIDC token (IDN-R01, IDN-R02, IDN-R11)
  - Given valid credentials, when BindUser is called, then the user identity is returned and the password field is empty
  - Given an invalid password, when BindUser is called, then authentication fails and a login-failed audit event is recorded
- `IDN-UC03` [P2] Member forced to change password clears the pass_change lock (IDN-R06)
  - Given a user locked with pass_change, when it submits a new different password, then the lock is removed and the new password is stored
  - Given a user locked with pass_change, when it submits the same password, then the change is rejected
- `IDN-UC04` [P2] Admin deletes a group and its users (IDN-R10)
  - Given a group with member users, when the delete action runs, then users and groups under it are removed asynchronously

## workspaces (WSP) - Workspaces are access containers grouping tree nodes as roots, scoped as admin, cell (room) or public link, secured by resource policies.
- **Workspace**: uuid, label, slug, description, scope, policies, attributes, rootNodes, lastUpdated
- `WSP-R01` A workspace groups one or more tree nodes as roots and grants access through resource policies attached to its UUID.
- `WSP-R02` Workspace scope is one of ADMIN, ROOM or LINK and determines its role: administration area, shared cell or public link.
- `WSP-R03` A workspace created without explicit policies defaults to READ for the standard profile and WRITE for the admin profile.
- `WSP-R04` Workspace label is limited to 500 characters, description to 1000, and slug must be unique.
- `WSP-R05` Updating an existing workspace requires a WRITE policy match on it, otherwise the request is forbidden.
- `WSP-R06` Deleting a workspace requires a WRITE policy match and removes the workspace record.
- `WSP-R07` Workspace root nodes are materialized as ACL entries so that node-level access derives from workspace membership.
- `WSP-R08` Each workspace carries default rights (read/write flags) and a quota value managed on the workspace record.
- `WSP-R09` Workspace search filters by scope and by the resource policy subjects visible to the caller, with limit and offset pagination.
- `WSP-R10` A workspace whose policies are not context-editable rejects modifications until the conflicting policy is resolved.

**Stories:**
- `WSP-UC01` [P1] Admin creates a workspace with custom policies (WSP-R01, WSP-R03, WSP-R04)
  - Given an admin, when a workspace is created without policies, then standard profile gets READ and admin profile gets WRITE
  - Given a label longer than 500 characters, when the workspace is saved, then validation rejects it
- `WSP-UC02` [P1] Member lists the workspaces they can access (WSP-R09)
  - Given a member with policies on two workspaces, when workspaces are searched, then only those two are returned
- `WSP-UC03` [P2] Admin deletes a workspace (WSP-R05, WSP-R06)
  - Given a workspace the admin cannot write, when delete is called, then the request is forbidden
  - Given write access, when delete is called, then the workspace is removed
- `WSP-UC04` [P3] Workspace exposes default rights and quota to members (WSP-R08)
  - Given a workspace with a quota value, when members list it, then default rights and quota are returned

## share-links (LNK) - Public share links expose tree nodes through a URL hash, backed by a LINK workspace, a hidden user and a docstore hash document.
- **ShareLink**: uuid, linkHash, linkUrl, label, description, passwordRequired, accessStart, accessEnd, maxDownloads, currentDownloads, viewTemplateName, targetUsers, restrictToTargetUsers, rootNodes, permissions, policies
- States ShareLink: created -> active -> expired | deleted
- `LNK-R01` Creating a share link creates a LINK-scope workspace, a dedicated hidden user and workspace-path ACLs for each root node.
- `LNK-R02` The public URL is composed of the link hash; the hash is at least HASH_MIN_LENGTH characters (default 12) and is user-editable unless disabled by configuration.
- `LNK-R03` Each link always gets a new hidden user; the client cannot supply or reuse another link's hidden user identity.
- `LNK-R04` Enabling, disabling or changing the link password recreates the hidden user so previous credentials never carry over.
- `LNK-R05` When configuration SHARE_FORCE_PASSWORD is set, creating a link without a password is rejected.
- `LNK-R06` AccessEnd stores an expiration timestamp after which the link no longer grants access.
- `LNK-R07` MaxDownloads caps total downloads per link; current downloads and per-target-user counters are tracked in the link document.
- `LNK-R08` RestrictToTargetUsers limits the link to a map of allowed users, each with its own download counter.
- `LNK-R09` Link permissions are a set of access types (NoAccess, Preview, Download, Upload) translated into ACLs for the hidden user.
- `LNK-R10` Updating label or description is rejected when the link workspace context is not editable.
- `LNK-R11` Deleting a link removes its hash document, hidden user and workspace.
- `LNK-R12` Link metadata is stored in the docstore keyed by the public hash so visitors resolve links without exposing internal UUIDs.

**Stories:**
- `LNK-UC01` [P1] Member shares a file or folder through a public link (LNK-R01, LNK-R02, LNK-R09)
  - Given a member with a file node, when a link is created with Download permission, then a LINK workspace, hidden user and hash URL are returned
  - Given a custom hash shorter than the minimum length, when the link is saved, then the request is rejected
- `LNK-UC02` [P1] Member protects a link with a password (LNK-R04, LNK-R05)
  - Given a link with password enabled, when the password is updated, then the hidden user is recreated with the new password
  - Given SHARE_FORCE_PASSWORD enabled, when a link without password is created, then it is rejected
- `LNK-UC03` [P1] Guest opens a link and downloads the shared content (LNK-R06, LNK-R09, LNK-R12)
  - Given an active link hash, when a guest resolves it, then the shared nodes are listed under the hidden user permissions
  - Given an expired link, when a guest resolves it, then access is denied
- `LNK-UC04` [P2] Member restricts a link to specific target users with download limits (LNK-R07, LNK-R08)
  - Given a link restricted to target users, when a non-listed visitor tries it, then access is denied
  - Given MaxDownloads reached, when another download is attempted, then it is blocked
- `LNK-UC05` [P2] Member revokes a link (LNK-R11)
  - Given an existing link, when it is deleted, then its hash document, hidden user and workspace are removed and the URL stops working

## cells (CEL) - Cells are shared rooms (ROOM-scope workspaces) that grant members ACL-based access to shared tree nodes, optionally time-limited.
- **Cell**: uuid, label, description, rootNodes, acls, accessEnd, policies
- States Cell: created -> active -> access_ended | deleted
- `CEL-R01` A cell is a ROOM-scope workspace that shares one or more tree nodes with a set of member ACLs.
- `CEL-R02` Cell members are granted through ACLs on the cell workspace combining user, group and role subjects.
- `CEL-R03` Updating a cell diffs current and target ACLs: removed grants are deleted and new grants are created.
- `CEL-R04` AccessEnd sets an expiration timestamp on member ACLs (excluding the owner's), disabling access after it passes.
- `CEL-R05` Setting AccessEnd to -1 restores member ACLs by clearing their expiration.
- `CEL-R06` A cell created over nodes flagged as cell roots gets a recycle_root ACL so deletions inside land in a recycle bin.
- `CEL-R07` Creating a cell over nodes the creator can only read produces a read-only cell for members.
- `CEL-R08` Updating a cell whose workspace context is not editable is rejected.
- `CEL-R09` Deleting a cell removes its workspace and the room root nodes.
- `CEL-R10` Editing a cell requires WRITE policy on the cell workspace.

**Stories:**
- `CEL-UC01` [P1] Member creates a cell over a folder and adds members (CEL-R01, CEL-R02, CEL-R03)
  - Given a member with a folder, when a cell is created with member ACLs, then members can access the folder through the cell
  - Given an existing cell, when a member grant is removed, then the corresponding ACL is deleted
- `CEL-UC02` [P1] Member collaborates inside a cell respecting ACL permissions (CEL-R02, CEL-R10)
  - Given a cell member with write ACL, when they upload a file inside the cell root, then the file is stored under the shared node
  - Given a member without write ACL, when they try to modify content, then the action is denied
- `CEL-UC03` [P2] Member creates a time-limited cell that expires automatically (CEL-R04, CEL-R05)
  - Given a cell with AccessEnd set, when the timestamp passes, then member ACLs expire and access stops
  - Given AccessEnd set to -1, when the cell is updated, then member ACL expiration is cleared
- `CEL-UC04` [P2] Member deletes a cell (CEL-R09)
  - Given an existing cell, when it is deleted, then the workspace and room root are removed

## file-tree (NOD) - The file tree stores nodes addressable by UUID or path, with recycle-bin deletion, content versions, metadata namespaces and pluggable storage.
- **TreeNode**: uuid, path, type, size, mtime, etag, meta, versions
- **ContentRevision**: uuid, nodeUuid, versionId, size, mtime
- States TreeNode: active -> in_recycle -> restored | purged
- `NOD-R01` Every file or folder is a node identified by a UUID and reachable by its canonical path; both addressing modes resolve to the same node.
- `NOD-R02` Deleting a node inside a workspace that has a recycle root moves it under the recycle bin node instead of destroying it.
- `NOD-R03` Nodes in the recycle bin can be restored to their original location or permanently purged by background jobs.
- `NOD-R04` A workspace without a recycle_root ACL hard-deletes nodes on removal.
- `NOD-R05` Uploads create content revisions so every file keeps a version history.
- `NOD-R06` Promoting a version copies its content onto the live node, optionally publishing a draft.
- `NOD-R07` Nodes carry per-namespace metadata updated in batches and searchable through the meta service.
- `NOD-R08` Paths follow POSIX rules; names with illegal characters or traversal attempts are rejected.
- `NOD-R09` Workspace quotas limit member storage through ACL quota actions evaluated on writes.
- `NOD-R10` Copy and move operations run as background jobs and preserve node metadata.
- `NOD-R11` Thumbnails, previews and indexes are generated asynchronously by scheduled jobs after content changes.
- `NOD-R12` Storage is provider-pluggable (local disk, S3-compatible and others) and large downloads can be served through presigned URLs.
- `NOD-R13` File content type is detected from the actual bytes, not only from the extension, before the object is stored.

**Stories:**
- `NOD-UC01` [P1] Member uploads a file into their space (NOD-R01, NOD-R05, NOD-R13)
  - Given a member with write access, when a file is uploaded, then a node is created and a content revision is recorded
  - Given a file whose bytes do not match its extension, when it is stored, then the detected content type is used
- `NOD-UC02` [P1] Member deletes a file and restores it from the recycle bin (NOD-R02, NOD-R03)
  - Given a node under a workspace with recycle root, when it is deleted, then it moves under the recycle bin node
  - Given a node in the recycle bin, when restore runs, then it returns to its original location
- `NOD-UC03` [P1] Member browses and searches nodes by path or metadata (NOD-R01, NOD-R07)
  - Given a node addressable by UUID and path, when either is requested, then the same node is returned
  - Given metadata set on a node, when meta is searched, then matching nodes are listed
- `NOD-UC04` [P2] Member reviews version history and promotes an old version (NOD-R05, NOD-R06)
  - Given a file with multiple revisions, when an old version is promoted, then its content becomes the live content
- `NOD-UC05` [P2] Member hits the workspace storage quota (NOD-R09)
  - Given a workspace quota, when a member exceeds it on write, then the write is denied

## audit-activity (AUD) - Structured audit events and activity streams record who did what on identities, workspaces, shares and nodes.
- **AuditEvent**: id, timestamp, actor, action, target, message
- **ActivityStream**: uuid, subscription, events
- `AUD-R01` Administrative and content actions emit structured audit events with numeric action codes covering login, node CRUD, workspace CRUD, identity, policy, cell and link changes.
- `AUD-R02` Every share link and cell creation, update or deletion writes an audit entry carrying the object UUID.
- `AUD-R03` Audit entries carry actor identity, timestamp, action id and target identifiers for traceability.
- `AUD-R04` Activity streams let subscribers receive node activity events filtered by subscription criteria.
- `AUD-R05` Failed logins and policy denials are audited with distinct action codes from successful ones.
- `AUD-R06` Audit records are append-only; only administrators can query the audit trail.

**Stories:**
- `AUD-UC01` [P2] Admin reviews the audit trail of administrative actions (AUD-R01, AUD-R03, AUD-R06)
  - Given admin actions on users and workspaces, when the audit trail is queried, then each action appears with actor, timestamp and target
- `AUD-UC02` [P2] Admin detects failed login attempts (AUD-R05)
  - Given repeated failed logins, when the audit trail is reviewed, then login-failed events are distinguishable from successes
- `AUD-UC03` [P3] Member subscribes to activity events on shared nodes (AUD-R04)
  - Given an activity subscription, when node events occur, then matching events are streamed to the subscriber

## Non-functional
- `NF01` All timestamps (AccessEnd, LastUpdated, audit events) are Unix epoch instants evaluated in UTC.
- `NF02` Permission and ACL lookups are cached locally with short eviction windows so hot paths do not hit the database per request.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 884b66a on branch v5-dev; v5 is a work-in-progress rewrite and some endpoints are stubs.
- `A02` Password recovery and email verification are delegated to the external identity provider and are not part of the extracted behavior.
- `A03` Quota enforcement is described at the ACL level; exact byte accounting is storage-driver dependent.

## Constraints
- **team**: na: upstream open-source project (pydio/cells); no delivery team
- **deadline**: na: upstream open-source project; no delivery deadline
- **budget_monthly**: na: upstream open-source project; no hosting budget
- **infra_allowed**: ['self-hosted single host or small cluster via Docker Compose', 'MongoDB document store for docstore data (users, workspaces, nodes, links)', 'SQL metadata store (MySQL or PostgreSQL) for events and locks', 'NATS event bus and queue for internal messaging', 'S3-compatible object storage (e.g. MinIO) or local disk for blobs', 'external OIDC/OAuth2 or LDAP identity provider']
- **infra_forbidden**: ['ephemeral or in-memory-only persistence for docstore and object storage', 'deployment without any reachable identity provider (OIDC or password bind)']

## Technical plan
- **language**: Go
- **api**: gRPC services fronted by a grpc-gateway REST/JSON edge
- **docstore**: MongoDB document store for users, workspaces, nodes, links and ACLs
- **metadata**: SQL store via gorm (MySQL/PostgreSQL) for events, locks and indexes
- **messaging**: NATS for internal events and work queues
- **object_storage**: pluggable blob driver (local disk, S3-compatible)
- **auth**: JWT verified against external OIDC providers; password bind for local login
- **deployment**: one binary per service role; Docker Compose bundles, Helm charts upstream
- `D01` Split the backend into role-scoped Go services (gateway, idm, broker, scheduler, docstore) talking gRPC, with a grpc-gateway REST edge.
  - because: Upstream cells is a Go microservices layout; constraints.infra_allowed already budgets MongoDB, a SQL metadata store, NATS and object storage as separate services.
  - rejected: Single monolithic process serving every role
  - accepted_loss: More moving parts to operate; local development needs the compose stack.
  - revisit_when: If the deployment target shrinks to one always-on host without compose.
- `D02` Store all business documents (users, groups, workspaces, tree nodes, share links) as MongoDB docstore collections keyed by UUID.
  - because: The upstream docstore driver is MongoDB and schemaless documents fit the ACL/policy-heavy model described by the WSP, CEL and LNK rules.
  - rejected: Normalized relational schema for every entity
  - accepted_loss: No referential integrity; ACL and uniqueness consistency is enforced in code.
  - revisit_when: If a deployment forbids MongoDB or requires SQL-only persistence.
- `D03` Authenticate API calls with JWTs issued by external OIDC providers, with password bind as the local-login fallback; no server sessions.
  - because: IDN-R01 requires JWT/OIDC authentication and constraints.infra_allowed permits an external identity provider.
  - rejected: Cookie sessions backed by a built-in user database as sole auth
  - accepted_loss: Password recovery, MFA and account lifecycle are delegated to the IdP.
  - revisit_when: If an air-gapped deployment has no reachable IdP.
- `D04` Run copy/move, thumbnail, preview and index generation as asynchronous background jobs fed by NATS queues.
  - because: NOD-R10 and NOD-R11 require async processing and NATS is part of constraints.infra_allowed.
  - rejected: Synchronous in-request processing of file operations
  - accepted_loss: Job latency and a queue backend become operational dependencies.
  - revisit_when: If workloads stay small enough for synchronous processing.

## Data model
- **AuditEvent**: id, timestamp, actor, action, target, message
- **ActivityStream**: uuid, subscription, events
  - events -> AuditEvent (one-to-many)
- **Cell**: uuid, label, description, rootNodes, acls, accessEnd, policies
  - workspace -> Workspace (one-to-one)
  - rootNodes -> TreeNode (many-to-many)
- **TreeNode**: uuid, path, type, size, mtime, etag, meta, versions
  - versions -> ContentRevision (one-to-many)
  - rootNodes -> Workspace (many-to-many)
  - rootNodes -> ShareLink (many-to-many)
- **ContentRevision**: uuid, nodeUuid, versionId, size, mtime
  - nodeUuid -> TreeNode (many-to-one)
- **User**: uuid, login, groupPath, attributes, roles, policies, isGroup
  - roles -> Role (many-to-many)
  - hiddenUser -> ShareLink (one-to-one)
- **Role**: uuid, label, policies, bitmask flags
- **ShareLink**: uuid, linkHash, linkUrl, label, description, passwordRequired, accessStart, accessEnd, maxDownloads, currentDownloads, viewTemplateName, targetUsers, restrictToTargetUsers, rootNodes, permissions, policies
  - workspace -> Workspace (one-to-one)
  - hiddenUser -> User (one-to-one)
  - rootNodes -> TreeNode (many-to-many)
- **Workspace**: uuid, label, slug, description, scope, policies, attributes, rootNodes, lastUpdated
  - rootNodes -> TreeNode (many-to-many)

## Contracts
- Contract `oidc-login` [http] OIDC identity provider -> identity-access (IDN-R01, IDN-R02)
  - idempotency: JWT verification is stateless; a token stays valid until expiry
- Contract `public-link-access` [http] share-links -> file-tree -> workspaces (LNK-R02, LNK-R06, LNK-R07, LNK-R09)
  - idempotency: Reads by link hash are side-effect free; downloads are counted per LNK-R07
- Contract `file-background-jobs` [job] file-tree -> Job worker pool (NOD-R03, NOD-R10, NOD-R11)
  - idempotency: Copy/move and purge jobs are idempotent per node UUID per NOD-R03/NOD-R10
  - on_failure: NATS redelivers failed jobs; recycle-bin purge retries until success
- Contract `audit-events` [event] audit-activity -> NATS event bus (AUD-R01, AUD-R04, AUD-R05)
  - idempotency: Events carry unique ids so subscribers can deduplicate
  - on_failure: Emission failure is logged; the audited action itself is not rolled back (AUD-R06)
- Contract `object-storage` [http] file-tree -> Object storage (NOD-R12, NOD-R13)
  - idempotency: Blob PUT is keyed by content/etag; presigned download URLs expire (NOD-R12)
- Contract `web-client` [screen] Web client -> identity-access -> workspaces -> share-links -> cells -> file-tree -> audit-activity (WSP-R01, CEL-R01, LNK-R01)

---
Gate status: OK
