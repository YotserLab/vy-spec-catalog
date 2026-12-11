# Spec (generated; do not edit)

**Secret management platform where organizations own projects of environments, folders and encrypted secrets, accessed by users and machine identities under scoped RBAC.**  (size L)

**Users:** org_admin: Organization administrator managing members, identities, roles, projects and org-level settings; org_member: Organization member holding limited org-level access; project_admin: Project member with full control over environments, folders, secrets, imports, members and project settings; project_member: Project member with role-defined permissions over secrets and folders; machine_identity: Non-human principal authenticating through an auth method (universal auth, token, OIDC, cloud) to act inside orgs and projects; system: Internal workers, queues, crons and the audit ingestion consumer acting without an interactive user

**Scope:** project lifecycle, default environments, project templates, soft-delete grace and restore; environment lifecycle, ordering and deletion grace; secret create, update, delete, versioning, personal overrides, tags, imports and sync trigger; folder commit history, point-in-time reconstruction and revert; RBAC: memberships, built-in and custom roles, grants, privileges, folder grants, temporary access; machine identities, universal auth and token auth rules, identity access tokens; audit log recording policy and buffered ingestion

**Out of scope:** user signup, SSO/SAML/OIDC/SCIM login flows and session internals; PKI, certificate manager, PAM, KMS, agent vault, secret scanning and code signing products; secret rotation provider internals, secret sync destination adapters and approval workflows; frontend behavior, localization and billing/license enforcement details; enterprise-only license checks beyond the seams noted in rules

## projects (PRJ) - Organization-owned projects with default environments, ordered environments, slug uniqueness, templates and soft-delete grace lifecycle.
- **Project**: id, orgId, name, slug, type, deleteAfter, softDeletedAt, kmsKeyId, encryptVersion, hasDeleteProtection
- **Environment**: id, projectId, name, slug, position, deleteAfter, softDeletedAt
- States Project: active -> soft-deleted -> hard-deleted | restored
- States Environment: active -> soft-deleted -> hard-deleted | restored
- `PRJ-R01` Creating a project creates the default environments Development, Staging and Production plus a root folder in each environment inside one transaction.
- `PRJ-R02` Project slug is unique per organization; a slug held by a pending-deletion project refuses reuse until the holder is permanently deleted.
- `PRJ-R03` Project deletion is soft-delete first, one update hides it from every read and sets deleteAfter; the hard-delete worker runs the cascade after the grace period.
- `PRJ-R04` A project cannot be deleted while it shares secrets with other projects and cross-project sharing is enabled; the sharing must be revoked first.
- `PRJ-R05` The last Certificate Manager project of an organization and the active default Certificate Manager project cannot be deleted.
- `PRJ-R06` Project deletion is serialized by a per-project lock; a second concurrent delete or restore attempt fails while the lock is held.
- `PRJ-R07` Restoring a project is refused while the hard-delete worker holds the delete lock, and revocations of leases that expired during deletion are requeued on restore.
- `PRJ-R08` Environments have an explicit ordering position; inserting at a position shifts later environments and deleting one closes the position gap.
- `PRJ-R09` Environment deletion is soft-delete with a grace period; restore is refused once deleteAfter has elapsed and the slug stays reserved while pending.
- `PRJ-R10` Environment slug and name are unique within the project and validated on create and update.
- `PRJ-R11` A project created from a template copies the template's roles, groups, members and environments; project-managed identities are bound to that project.
- `PRJ-R12` New projects are metered on the Secret Manager identities dimension and updating project settings invalidates cached secret reads for the project and its share targets.

**Stories:**
- `PRJ-UC01` [P1] Admin creates a secrets project and gets working environments (PRJ-R01, PRJ-R02, PRJ-R11)
  - Given a valid project name and slug, when creation succeeds, then dev, staging and prod environments and their root folders exist
  - Given a slug held by a pending-deletion project, when creation is attempted, then it fails naming the holder state
- `PRJ-UC02` [P1] Admin deletes a project and later restores it inside the grace period (PRJ-R03, PRJ-R06, PRJ-R07)
  - Given a project with no outgoing secret shares, when deletion is requested, then it disappears from reads with a deleteAfter timestamp
  - Given the project is soft-deleted and grace has not elapsed, when restore is requested, then it becomes active again
  - Given the hard-delete worker holds the lock, when restore is attempted, then it fails
- `PRJ-UC03` [P2] Admin reorders and removes environments (PRJ-R08, PRJ-R09, PRJ-R10)
  - Given an environment at position 2, when a new environment is inserted at position 2, then existing positions shift down
  - Given a deleted environment inside its grace period, when its slug is reused, then it is refused until permanent deletion

## secrets (SEC) - Encrypted secrets inside project environments and folders, with versioning, personal overrides, tags, imports, reminders and commit history.
- **Secret**: id, folderId, secretBlindIndex, type, version, userId, tags
- **SecretVersion**: id, secretId, version, encryptedValue, skipMultilineEncoding
- **Folder**: id, projectId, envId, name, path
- **SecretImport**: id, folderId, sourceFolderId, isReplication, position
- **SecretTag**: id, projectId, name
- States Secret: active -> deleted
- States SecretImport: active -> deleted
- States Folder: active -> deleted
- `SEC-R01` A secret can only be created, updated or deleted inside an existing folder path of a project environment; a missing folder fails with not found.
- `SEC-R02` Secrets are Shared or Personal; only user principals can create or update Personal secrets, machine identities are rejected.
- `SEC-R03` A Personal secret requires an existing Shared secret with the same name in the folder and acts as that user's override.
- `SEC-R04` A Personal secret cannot change its key name; Shared secrets can be renamed via newSecretName which recomputes the blind index.
- `SEC-R05` Secret names are stored and looked up through a per-project blind index, so name uniqueness and search never rely on plaintext name columns.
- `SEC-R06` Secret values are stored AES-256-GCM encrypted as ciphertext, IV and tag; every update writes a new version starting at 1 and incrementing.
- `SEC-R07` Updating a Shared secret enqueues a sync job to configured destinations; Personal secret writes do not trigger sync.
- `SEC-R08` Reading secret metadata and reading the decrypted value are separate permissions; responses hide the value when the actor lacks read-value on that environment and path.
- `SEC-R09` Every tag referenced on write must already exist in the project or the whole write fails.
- `SEC-R10` Secret imports may point to another environment or project only when the organization enables cross-project sharing and the plan allows it; cyclic imports and duplicate imports of the same source path are refused.
- `SEC-R11` Each write to a folder produces a commit recording actor, message and ordered changes; changes filtered out as ignored produce no commit.
- `SEC-R12` Folder state at any past commit is reconstructed from the nearest checkpoint plus replayed commits; checkpoints are created once enough commits accumulate.
- `SEC-R13` Reverting a commit restores the previous state as new secret versions; the first commit of a folder cannot be reverted.
- `SEC-R14` Folder size is capped; writes and restored values exceeding the folder byte limit are rejected.
- `SEC-R15` Secret reminders evaluate on update and schedule notifications from the secret's reminder fields.

**Stories:**
- `SEC-UC01` [P1] Member stores and later rotates a shared secret (SEC-R01, SEC-R06, SEC-R08, SEC-R07)
  - Given a folder in the dev environment, when a secret is created, then version 1 exists with encrypted value
  - Given an existing secret, when its value is updated, then a new version is written and a sync job is queued
  - Given an actor without read-value, when the secret is read, then the value field is hidden
- `SEC-UC02` [P1] User overrides a shared secret with a personal value (SEC-R02, SEC-R03, SEC-R04, SEC-R05)
  - Given a shared secret named API_KEY, when the user creates a personal API_KEY, then it is stored as their override
  - Given no shared API_KEY exists, when the user tries a personal API_KEY, then creation fails
  - Given a personal secret, when a rename is attempted, then it is rejected
- `SEC-UC03` [P2] Admin reviews and reverts folder history (SEC-R11, SEC-R12, SEC-R13, SEC-R14)
  - Given several commits on a folder, when the state at an older commit is requested, then it is reconstructed from checkpoint plus replayed changes
  - Given a non-first commit, when revert is requested, then secrets return to the prior state as new versions
  - Given the first commit, when revert is requested, then it fails
- `SEC-UC04` [P2] Admin imports secrets from another folder or project (SEC-R09, SEC-R10)
  - Given cross-project sharing disabled on the org, when a cross-project import is created, then it is refused
  - Given an import whose source would create a cycle, when creation is attempted, then it fails
  - Given a tag id that does not exist, when a tagged secret write occurs, then it fails

## access (ACC) - Memberships, built-in and custom roles, grants, privileges, folder grants and temporary access that decide what each actor can do in an org or project.
- **Membership**: id, scope, scopeOrgId, scopeProjectId, actorType, actorId, status
- **Role**: id, slug, name, rules, isCustom
- **Grant**: id, membershipId, role, customRoleId, isTemporary, startsAt, endsAt
- **Privilege**: id, actorType, actorId, projectId, name, permissions
- **FolderGrant**: id, folderId, role
- States Membership: invited -> active -> removed
- States Grant: active -> expired -> removed
- `ACC-R01` Actor grants resolve memberships at org, project and resource scopes with groups expanded; expired temporary roles and privileges are dropped on every read.
- `ACC-R02` Rule precedence is deny-last-match, cannot rules from any role are evaluated after allows so one role's deny is not undone by another's allow.
- `ACC-R03` Custom roles have a slug unique per owner, rules that may only template identity attributes, and cannot be deleted while a membership role still uses them.
- `ACC-R04` A membership must hold at least one permanent role; temporary roles require a start time and an end range after the start.
- `ACC-R05` An actor added to a project must still effectively reach its parent organization; otherwise the membership write is refused.
- `ACC-R06` An actor cannot grant privileges or assign roles exceeding what they themselves hold; boundary violations fail with permission denied.
- `ACC-R07` The last-admin guard serializes on a lock, counts remaining admins, then writes, so concurrent demotions cannot remove the final administrator.
- `ACC-R08` Folder grants are additional privileges pinned to an exact folder path and environment, never apply below that path, and place their deny rules before allows.
- `ACC-R09` Built-in admin membership ignores folder grants entirely; a custom role merely slugged admin is not treated as built-in.
- `ACC-R10` Role slugs resolve to built-in roles or the scope owner's custom roles; an unknown slug is refused unless the caller explicitly ignores unresolved roles.
- `ACC-R11` Removing a membership emits a removal event inside the same transaction as the delete.
- `ACC-R12` Privilege names are unique per actor and project; deleting a privilege also revokes the approval grant behind it.
- `ACC-R13` A project membership listing is reachable only for projects in orgs where the actor holds an active org membership, directly or through a group.

**Stories:**
- `ACC-UC01` [P1] Admin grants a member folder-scoped access without widening project rights (ACC-R08, ACC-R09, ACC-R02)
  - Given a folder grant for path /prod/db, when the member reads secrets elsewhere in prod, then only that folder's rules apply
  - Given a built-in admin, when folder grants exist, then they do not restrict the admin
  - Given one grant denies edit and another allows it at the same folder, when rules are built, then the deny wins
- `ACC-UC02` [P1] Admin creates a custom role and assigns it to a member (ACC-R03, ACC-R06, ACC-R10)
  - Given a custom role slug already used in the org, when a duplicate is created, then it fails
  - Given a rule templating a non-identity attribute, when the role is saved, then it is rejected
  - Given an actor without the privileges being granted, when assignment is attempted, then it fails the boundary check
- `ACC-UC03` [P2] Admin issues temporary access that expires automatically (ACC-R01, ACC-R04, ACC-R07)
  - Given a temporary grant with start and end, when the end passes, then reads no longer include it
  - Given the last admin is demoted concurrently, when both writes reach the guard, then one fails

## identities (IDN) - Machine identities with auth methods (universal auth, token auth, OIDC, cloud IAM), client secrets, lockout, trusted IPs and short-lived access tokens.
- **Identity**: id, orgId, name, hasDeleteProtection, projectId
- **IdentityAuthMethod**: id, identityId, authMethod, clientId, accessTokenTTL, accessTokenMaxTTL, lockoutEnabled, lockoutThreshold, lockoutDurationSeconds, clientSecretTrustedIps
- **ClientSecret**: id, identityAuthMethodId, clientSecretHash, clientSecretPrefix, isClientSecretRevoked, clientSecretTTL, clientSecretNumUses, clientSecretNumUsesLimit
- **IdentityAccessToken**: id, identityId, accessToken, accessTokenMaxTTL, accessTokenNumUses, accessTokenNumUsesLimit
- States Identity: active -> deleted
- States ClientSecret: active -> revoked | expired
- States IdentityAccessToken: active -> expired | revoked
- `IDN-R01` An identity belongs to an organization through an org membership with a role; identities managed by a project cannot be edited through org-level endpoints.
- `IDN-R02` Delete protection on an identity blocks its deletion until the flag is removed.
- `IDN-R03` Identity names containing log-unsafe characters are rejected on update.
- `IDN-R04` Universal auth login requires a valid clientId and clientSecret; failures return unauthorized with a machine-readable reason code.
- `IDN-R05` Login is refused from IPs outside the auth method's trusted IP list when one is configured.
- `IDN-R06` Failed universal auth logins increment a lockout counter; reaching the threshold locks the auth method for the configured duration and a successful login clears it.
- `IDN-R07` A client secret with a TTL is auto-revoked when it expires, and one reaching its usage limit is revoked on the next login attempt.
- `IDN-R08` accessTokenTTL cannot exceed accessTokenMaxTTL on create or update of an auth method or token.
- `IDN-R09` Login may name an organization slug to scope into a sub-organization; the identity must hold an effective membership there or the login is refused.
- `IDN-R10` An identity belonging to a sub-organization is always scoped to that org; the requested slug cannot move it elsewhere.
- `IDN-R11` Assigning a custom org role to an identity requires the plan's RBAC feature.
- `IDN-R12` Client secrets are stored hashed and matched by prefix plus hash comparison; plaintext secrets are never persisted.
- `IDN-R13` Issued identity access tokens carry their own TTL and optional usage limit and are revoked independently of the auth method.

**Stories:**
- `IDN-UC01` [P1] Admin provisions a machine identity and lets it authenticate (IDN-R01, IDN-R08, IDN-R11, IDN-R12)
  - Given an org admin, when an identity with universal auth is created, then it holds an org membership and a clientId/clientSecret pair
  - Given accessTokenTTL above maxTTL, when the auth method is saved, then it fails
  - Given a plan without RBAC, when a custom role is assigned, then it fails
- `IDN-UC02` [P1] Machine logs in and is throttled after failures (IDN-R04, IDN-R05, IDN-R06, IDN-R07)
  - Given wrong credentials, when login is attempted, then unauthorized with a reason code and the failure counter increments
  - Given the counter reaches the threshold, when login is retried during the lockout window, then it is refused as temporarily locked
  - Given an expired or usage-exhausted client secret, when login is attempted, then it is revoked and refused
- `IDN-UC03` [P2] Identity authenticates into a sub-organization (IDN-R09, IDN-R10)
  - Given an identity with membership in sub-org B, when login names org B's slug, then the token is scoped to B
  - Given no membership in B, when login names B's slug, then it is refused

## audit (AUD) - Append-only audit event recording with plan-gated retention and buffered asynchronous ingestion into Postgres or ClickHouse.
- **AuditLogEntry**: id, orgId, projectId, event, actor, metadata, expiresAt
- **AuditLogPolicy**: planRetention, projectRetention, eventClassSwitches
- States AuditLogEntry: recorded -> stored
- `AUD-R01` Domains record events through a single recorder; record never throws to the caller, failures are logged and counted as dropped.
- `AUD-R02` recordOrThrow exists for callers that retry; events are recorded only after the caller's transaction commits.
- `AUD-R03` An event is kept only when the plan keeps audit logs and its event class switch is on; management and data-access events never consult the switches.
- `AUD-R04` A project id belonging to another organization is refused and counted, so a wrong id cannot write into another tenant's log.
- `AUD-R05` Entry retention is the project's retention bounded by the plan's retention and capped for the ClickHouse backend.
- `AUD-R06` Ingestion drains a buffered stream into Postgres or ClickHouse idempotently on entry id; a failed store leaves the buffer untrimmed so the next drain retries.
- `AUD-R07` Buffered entries that are corrupt or missing orgId or expiresAt are skipped and trimmed without blocking the batch.
- `AUD-R08` Postgres audit storage can be disabled per batch by instance config while consumers still receive the batch, keeping log streams working.

**Stories:**
- `AUD-UC01` [P1] Sensitive action is durably logged without slowing the request (AUD-R01, AUD-R02, AUD-R04)
  - Given a secret deletion by an org member, when the transaction commits, then an audit entry is appended asynchronously
  - Given a recorder failure, when the action completes, then the request still succeeds and the drop is counted
  - Given a project id from another org, when recording is attempted, then it is refused
- `AUD-UC02` [P2] Operator disables Postgres audit storage but keeps streams alive (AUD-R06, AUD-R07, AUD-R08)
  - Given the disable flag is on, when a batch drains, then nothing lands in Postgres but consumers still receive it
  - Given a corrupt buffered entry, when the batch drains, then it is skipped and the rest is stored

## Non-functional
- `NF01` Secret values and names are stored only as ciphertext plus blind indexes, never as plaintext columns.
- `NF02` Authorization checks run per request against the actor's resolved grants, with folder grants layered over role rules at their exact path.
- `NF03` Grant reads are cached behind a fingerprint of memberships, roles and privileges, so permission changes take effect without manual cache invalidation.
- `NF04` Audit recording is asynchronous through a buffered stream and never blocks or fails the caller's request.
- `NF05` Destructive lifecycle operations (project, environment delete) use soft-delete grace periods with a hard-delete worker performing the final purge.
- `NF06` The public API is exposed under versioned prefixes such as api v1, v2 and v3 so breaking changes ship under a new version.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream main at commit b78bf6a; coverage is partial and centered on projects, secrets, access control, identities and audit.
- `A02` Enterprise (ee) features are described only where they shape shared behavior such as RBAC plan gates, groups and audit retention; their internals stay out of scope.
- `A03` Actor names collapse org-level and project-level permission variants into the admin/member families used by the spec.

## Constraints
- **team**: na: catalog spec; upstream maintained by Infisical Inc. and the open-source community
- **deadline**: na: catalog spec extracted from upstream, not a delivery project
- **budget_monthly**: na: open-source self-hosted; only infrastructure costs apply
- **infra_allowed**: ['docker-compose self-hosted stack (backend, frontend, PostgreSQL, Redis)', 'optional ClickHouse for audit log storage', 'optional gateway component for network-restricted secret delivery']
- **infra_forbidden**: ['serverless-only deployment (long-running Node.js services plus PostgreSQL and Redis are required)']

## Technical plan
- **backend**: TypeScript modular monolith under backend/src (domains, services, queue) on Node.js
- **frontend**: React + Vite admin dashboard
- **database**: PostgreSQL for application data; optional ClickHouse for audit log storage
- **queue**: Redis-backed job queues for secret sync, scheduled work and notifications
- **crypto**: envelope encryption with per-project KMS keys plus blind indexes for secret names
- **gateway**: optional Go gateway component for secret delivery into network-restricted environments
- `D01` Keep the backend as one modular TypeScript monolith with domain folders
  - because: secrets, access, identities, projects and audit share transactions and auth context; upstream organizes backend/src into domains and services
  - rejected: splitting each domain into its own deployable service
  - accepted_loss: one release cycle and shared blast radius
  - revisit_when: constraints require independent scaling of secret-sync workloads
- `D02` Encrypt secret values with AES-256-GCM under per-project KMS keys and store names via blind indexes
  - because: NF01 forbids plaintext at rest while SEC-R05 still allows name lookup
  - rejected: application-level single master key or plaintext name columns
  - accepted_loss: key management and rotation complexity per project
  - revisit_when: a managed KMS/HSM replaces the internal KMS domain
- `D03` Record audit events through a single buffered recorder drained idempotently into Postgres or ClickHouse
  - because: AUD-R01 to AUD-R07 need non-blocking writes with retention and corruption tolerance
  - rejected: synchronous audit writes on every request path
  - accepted_loss: brief windows where events sit in the buffer
  - revisit_when: audit completeness requirements forbid any buffering
- `D04` Push secret changes to configured destinations through queued sync jobs
  - because: SEC-R07 keeps secret writes fast while propagation is asynchronous and retriable
  - rejected: synchronous fan-out to every destination on write
  - accepted_loss: consumers may observe secrets slightly after the write commits
  - revisit_when: a destination requires read-your-writes consistency
- `D05` Ship an optional gateway component for network-restricted delivery
  - because: secrets often must reach private networks where the central API cannot be reached inbound
  - rejected: requiring inbound connectivity to every runtime
  - accepted_loss: another component to operate and secure
  - revisit_when: all deployments can reach the central API directly

## Data model
- **Project**: id, orgId, name, slug, type, deleteAfter, softDeletedAt, kmsKeyId, encryptVersion, hasDeleteProtection
  - projectId -> Environment (one-to-many)
  - projectId -> Folder (one-to-many)
  - projectId -> SecretTag (one-to-many)
  - projectId -> Privilege (one-to-many)
- **Environment**: id, projectId, name, slug, position, deleteAfter, softDeletedAt
  - projectId -> Project (many-to-one)
  - envId -> Folder (one-to-many)
- **Folder**: id, projectId, envId, name, path
  - projectId -> Project (many-to-one)
  - envId -> Environment (many-to-one)
  - folderId -> Secret (one-to-many)
  - folderId -> SecretImport (one-to-many)
  - sourceFolderId -> SecretImport (one-to-many)
  - folderId -> FolderGrant (one-to-many)
- **Secret**: id, folderId, secretBlindIndex, type, version, userId, tags
  - folderId -> Folder (many-to-one)
  - secretId -> SecretVersion (one-to-many)
- **SecretVersion**: id, secretId, version, encryptedValue, skipMultilineEncoding
  - secretId -> Secret (many-to-one)
- **SecretImport**: id, folderId, sourceFolderId, isReplication, position
  - folderId -> Folder (many-to-one)
  - sourceFolderId -> Folder (many-to-one)
- **SecretTag**: id, projectId, name
  - projectId -> Project (many-to-one)
- **Membership**: id, scope, scopeOrgId, scopeProjectId, actorType, actorId, status
  - scopeProjectId -> Project (many-to-one)
  - membershipId -> Grant (one-to-many)
- **Role**: id, slug, name, rules, isCustom
  - customRoleId -> Grant (one-to-many)
- **Grant**: id, membershipId, role, customRoleId, isTemporary, startsAt, endsAt
  - membershipId -> Membership (many-to-one)
  - customRoleId -> Role (many-to-one)
- **Privilege**: id, actorType, actorId, projectId, name, permissions
  - projectId -> Project (many-to-one)
- **FolderGrant**: id, folderId, role
  - folderId -> Folder (many-to-one)
- **AuditLogEntry**: id, orgId, projectId, event, actor, metadata, expiresAt
  - projectId -> Project (many-to-one)
- **AuditLogPolicy**: planRetention, projectRetention, eventClassSwitches
- **Identity**: id, orgId, name, hasDeleteProtection, projectId
  - projectId -> Project (many-to-one)
  - identityId -> IdentityAuthMethod (one-to-many)
  - identityId -> IdentityAccessToken (one-to-many)
- **IdentityAuthMethod**: id, identityId, authMethod, clientId, accessTokenTTL, accessTokenMaxTTL, lockoutEnabled, lockoutThreshold, lockoutDurationSeconds, clientSecretTrustedIps
  - identityId -> Identity (many-to-one)
  - identityAuthMethodId -> ClientSecret (one-to-many)
- **ClientSecret**: id, identityAuthMethodId, clientSecretHash, clientSecretPrefix, isClientSecretRevoked, clientSecretTTL, clientSecretNumUses, clientSecretNumUsesLimit
  - identityAuthMethodId -> IdentityAuthMethod (many-to-one)
- **IdentityAccessToken**: id, identityId, accessToken, accessTokenMaxTTL, accessTokenNumUses, accessTokenNumUsesLimit
  - identityId -> Identity (many-to-one)

## Contracts
- Contract `secret_read_write_api` [http] secrets -> api_clients (SEC-R01, SEC-R05, SEC-R08, SEC-R11)
  - idempotency: writes record ordered commits per folder; blind-indexed names make lookups deterministic (SEC-R05, SEC-R11)
- Contract `secret_sync_jobs` [queue] secrets -> external_secret_stores (SEC-R07)
  - idempotency: sync jobs are queued per write and safe to re-run
  - on_failure: failed sync jobs retry through the queue; the secret write itself is already committed (SEC-R07)
- Contract `audit_log_ingestion` [queue] audit -> clickhouse (AUD-R01, AUD-R03, AUD-R06, AUD-R07)
  - idempotency: drain into Postgres or ClickHouse is idempotent on entry id (AUD-R06)
  - on_failure: corrupt or incomplete buffered entries are skipped and counted (AUD-R07)
- Contract `machine_identity_login` [http] identities -> access (IDN-R04, IDN-R05, IDN-R06, IDN-R12, IDN-R13)
  - idempotency: login attempts are stateless; lockout counters bound brute force (IDN-R06)
- Contract `folder_commit_history` [http] secrets -> api_clients (SEC-R11, SEC-R12, SEC-R13)
  - idempotency: reverting a commit restores previous state as new versions, never rewrites history (SEC-R13)

---
Gate status: OK
