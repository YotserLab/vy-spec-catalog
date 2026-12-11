# Spec (generated; do not edit)

**Bitwarden server is a zero-knowledge password manager backend: encrypted vaults, organizations with roles, collections, groups and enforceable policies.**  (size L)

**Users:** user: Person with a personal vault who may also belong to organizations; organization_owner: Organization member with full administrative control including ownership transfer; organization_admin: Organization member with administrative rights over members, groups, collections and policies; organization_member: Confirmed organization member whose vault access is mediated by collections and groups; organization_custom: Member with a custom role granting a subset of administrative permissions; api_client: Machine client authenticating with an organization API key or equivalent credential

**Scope:** user account lifecycle, KDF parameters, password reset and two-factor authentication; organization and organization-user lifecycle, roles, permissions, groups and invite links; collections and collection-user/group permission flags; organization policies, requirements and enforcement points; ciphers (vault items): types, ownership, folders, soft delete, permissions and sync push

**Out of scope:** client-side encryption, vault unlocking and crypto implementation details; billing plans, subscriptions, payment providers and seat metering internals; SSO/SAML/OIDC provider configuration flows and SCIM/directory connector protocols; Secrets Manager, PAM, Event collection and other product modules; notification delivery channels (email templates, push providers) internals

## accounts (ACC) - User accounts with KDF-derived password verification, two-factor providers, sessions and password reset flows.
- **User**: id, email, email_verified, master_password_hash, kdf, kdf_iterations, kdf_memory, kdf_parallelism, two_factor_providers, security_stamp, key, public_key, private_key, signed_public_key, force_password_reset, failed_login_count, last_failed_login_date
- **Device**: id, user_id, name, type, identifier
- **AuthRequest**: id, user_id, type, expires
- States User: active -> force_password_reset -> active | deleted
- States Device: active -> revoked -> deleted
- `ACC-R01` User email is the unique login identifier and must be verified before full account use.
- `ACC-R02` Passwords are verified server-side through a KDF whose type and parameters are stored per user, supporting PBKDF2-SHA256 and Argon2id.
- `ACC-R03` Failed login attempts increment a counter and timestamp on the user record used for abuse tracking.
- `ACC-R04` A successful or reset password change updates the password hash, revision dates and last-password-change timestamp atomically.
- `ACC-R05` Setting ForcePasswordReset marks the account so the next login must complete a password change before normal use.
- `ACC-R06` Password reset completion replaces the stored password hash, updates revision and last-password-change timestamps, and sets ForcePasswordReset.
- `ACC-R07` Two-factor authentication is configured through named providers stored on the user and can be fully reset by an authorized administrator flow.
- `ACC-R08` Users hold an asymmetric key pair used to rotate and re-wrap the symmetric vault key; the signed public key is what others trust.
- `ACC-R09` Devices are registered per user with a name and type and can be individually revoked.
- `ACC-R10` Organizations enrolled in account recovery store per-member reset-password keys enabling admin-initiated master password resets.
- `ACC-R11` An admin account-recovery reset requires the organization feature enabled, the policy enabled, and a confirmed or recoverable member enrolled with a valid reset-password key.
- `ACC-R12` Admin account recovery can reset the master password, reset two-factor, or both, and pushes a logout to the user's sessions.

**Stories:**
- `ACC-UC01` [P1] User registers and logs in with email and master password (ACC-R01, ACC-R02)
  - Given a new email, when registration completes, then a user record with KDF parameters and password hash is created
  - Given correct credentials, when login runs, then authentication succeeds; given a wrong password, then it fails without leaking which factor was wrong
- `ACC-UC02` [P1] User resets a forgotten password via email token (ACC-R06, ACC-R05)
  - Given a reset request, when the reset completes, then the password hash is replaced and ForcePasswordReset is set
- `ACC-UC03` [P1] Organization admin recovers a member's account (ACC-R11, ACC-R12)
  - Given an org with UseResetPassword and the policy enabled, when an enrolled member is recovered, then the master password can be reset and the user is logged out
  - Given a member without a valid reset-password key, when recovery is attempted, then it is rejected
- `ACC-UC04` [P2] User enables two-factor and manages devices (ACC-R07, ACC-R09)
  - Given an authenticated user, when a two-factor provider is enabled, then it is stored on the user record
  - Given a registered device, when it is revoked, then it can no longer be used for verification

## organizations (ORG) - Organizations, organization-user lifecycle and roles, groups, collections assignment and feature flags.
- **Organization**: id, name, plan_type, seats, enabled, status, use_policies, use_sso, use_groups, use_reset_password, public_key, private_key
- **OrganizationUser**: id, organization_id, user_id, email, status, type, key, reset_password_key, permissions, access_secrets_manager
- **Group**: id, organization_id, name, external_id
- **GroupUser**: group_id, organization_user_id
- States Organization: pending -> created -> managed | disabled
- States OrganizationUser: staged -> invited -> accepted -> confirmed | revoked -> restored
- `ORG-R01` Organization-user status transitions are guarded: staged can only be invited, invited only accepted, accepted only confirmed, and any non-revoked state can be revoked.
- `ORG-R02` Revoking an organization user records its prior status in a side field so restore returns it to exactly that status.
- `ORG-R03` Accepting an invitation links the user account to the organization-user record and clears the invite email; confirming requires the member to be accepted and sets the encrypted organization key.
- `ORG-R04` Organization user types are owner, admin, user and custom; the legacy manager type is permanently removed.
- `ORG-R05` Custom-type members carry an explicit permissions blob evaluated instead of the fixed role matrix.
- `ORG-R06` The last confirmed owner of an organization cannot be removed or demoted, protecting administrative continuity.
- `ORG-R07` Organization capability flags such as UsePolicies, UseSso, UseGroups and UseResetPassword gate whether the corresponding feature is available.
- `ORG-R08` Staged members are tracked for provisioning but do not consume a seat, are not subject to policies and are not invited.
- `ORG-R09` Groups are named per organization and membership is a join table linking groups to organization users; groups can be granted collection access.
- `ORG-R10` Free-plan organizations limit how many members may hold admin or owner roles.
- `ORG-R11` Organization deletion is asynchronous through a delete-task mechanism rather than inline.
- `ORG-R12` Organization domains let an org claim email domains so matching signups are associated or restricted.

**Stories:**
- `ORG-UC01` [P1] Admin invites a member who accepts and gets confirmed (ORG-R01, ORG-R03, ORG-R04)
  - Given an invited member, when they accept, then status becomes accepted and user_id is linked
  - Given an accepted member and a valid confirmation key, when an admin confirms, then status becomes confirmed and the org key is stored
  - Given a staged member, when invite is attempted out of order, then the transition is rejected
- `ORG-UC02` [P1] Admin revokes and later restores a member (ORG-R01, ORG-R02)
  - Given a confirmed member, when revoked, then the prior status is remembered
  - Given a revoked member, when restored, then they return to confirmed rather than restarting the invite flow
- `ORG-UC03` [P1] Group membership grants collection access (ORG-R09)
  - Given a group with collection access, when a member joins the group, then the member inherits the group's collection permissions
- `ORG-UC04` [P2] Owner protection prevents orphaning the organization (ORG-R06)
  - Given only one confirmed owner remains, when removal is attempted, then it is rejected

## collections (COL) - Organization collections with direct user and group grants carrying read-only, hide-passwords and manage flags.
- **Collection**: id, organization_id, name, type, external_id, default_user_collection_email
- **CollectionUser**: collection_id, organization_user_id, read_only, hide_passwords, manage
- **CollectionGroup**: collection_id, group_id, read_only, hide_passwords, manage
- States Collection: active -> deleted
- `COL-R01` Collections belong to exactly one organization and have a name plus an optional external id for provisioning.
- `COL-R02` Two collection types exist: shared collections for the organization and default-user collections created per member for personal organization items.
- `COL-R03` Direct access is granted per organization user through a join record carrying read-only, hide-passwords and manage flags.
- `COL-R04` Indirect access is granted per group through an equivalent join record so every group member inherits the same flags.
- `COL-R05` Read-only grants allow viewing items but forbid creating, editing or deleting them.
- `COL-R06` Hide-passwords grants let users see items but mask password and TOTP fields.
- `COL-R07` Manage grants let a member administer the collection itself including renaming, deleting and assigning further access.
- `COL-R08` Effective access for a member is the union of direct grants and grants through every group the member belongs to.
- `COL-R09` Collection limits can be configured per organization, including restricting who may create or delete collections.
- `COL-R10` When organization data ownership is enabled, each confirmed member receives a personal default collection for their organization items.

**Stories:**
- `COL-UC01` [P1] Admin grants a group read-only access to a collection (COL-R04, COL-R05, COL-R08)
  - Given a group grant with read_only, when a member lists vault items, then collection items are visible but edits are rejected
  - Given a member in two groups with different grants, when access is evaluated, then the union of permissions applies
- `COL-UC02` [P1] Member with manage grant administers a collection (COL-R07)
  - Given a manage grant, when the member renames or reassigns access, then the change is allowed
  - Given no manage grant, when the member tries to delete the collection, then it is rejected
- `COL-UC03` [P2] Organization data ownership creates personal collections (COL-R02, COL-R10)
  - Given the data-ownership policy active, when a member is confirmed, then a default user collection exists for their organization items

## policies (POL) - Organization policies as typed requirements evaluated against members, with exemptions and enforcement points.
- **Policy**: id, organization_id, type, enabled, data_model
- **PolicyDetails**: organization_id, organization_user_id, user_id, status, type
- **PolicyRequirement**: type, exempt_roles, exempt_statuses, exempt_providers
- States Policy: disabled -> enabled -> disabled
- `POL-R01` Each organization can hold one policy per policy type, covering login, vault and member-management concerns.
- `POL-R02` Policy types include two-factor requirement, master password rules, password generator, single organization, require SSO, data ownership, reset password, session timeout and send controls among others.
- `POL-R03` Policy requirements are computed per user by aggregating the policies of every organization they belong to.
- `POL-R04` Owners and admins are exempt from the require-SSO policy unless a global setting enforces SSO for all users.
- `POL-R05` Each policy type defines its own exemptions by role, membership status and provider origin; revoked memberships are commonly exempt.
- `POL-R06` The two-factor policy blocks confirming or restoring members who lack two-factor, and disabling all 2FA later triggers revocation from enforcing organizations.
- `POL-R07` The single-organization policy prevents a user from being confirmed into a second organization or into an organization whose members are restricted.
- `POL-R08` The account-recovery policy with auto-enroll enabled provisions reset-password keys during confirmation and deletes emergency access on compliance.
- `POL-R09` Master password and password generator policies define complexity and generation constraints enforced client-side from server-provided requirements.
- `POL-R10` Maximum vault timeout and related session policies bound how long a vault may stay unlocked.
- `POL-R11` Policy enforcement happens at defined points such as member confirmation, login and two-factor changes rather than continuously in the background.

**Stories:**
- `POL-UC01` [P1] Two-factor policy blocks unprotected member confirmation (POL-R06)
  - Given an org with 2FA policy enabled, when a member without 2FA is confirmed, then confirmation fails
  - Given a confirmed member disables all 2FA, when policies are re-evaluated, then the member is revoked from enforcing organizations
- `POL-UC02` [P1] Require-SSO forces SSO login for members (POL-R04, POL-R05)
  - Given a confirmed member of an org with require-SSO, when they log in with password, then SSO is required
  - Given an owner or admin, when the global exemption applies, then they may still use password login
- `POL-UC03` [P2] Single-organization policy blocks multi-org membership (POL-R07)
  - Given a user already in an org with single-org policy, when they try to join another org, then confirmation is rejected

## vault (VLT) - Ciphers (vault items) covering personal and organization ownership, folders, soft delete, collection-mediated permissions and sync push.
- **Cipher**: id, user_id, organization_id, type, data, key, folders, favorites, attachments, deleted_date, revision_date, reprompt
- **Folder**: id, user_id, name
- **CollectionCipher**: collection_id, cipher_id
- **SecurityTask**: id, cipher_id, type, status, organization_id
- States Cipher: active -> soft_deleted -> restored | permanently_deleted
- `VLT-R01` A cipher belongs either to a user (personal vault) or to an organization, never ambiguously to both.
- `VLT-R02` Cipher types include login, secure note, card, identity, SSH key and several document types.
- `VLT-R03` Cipher data is stored as an encrypted blob whose structure is opaque to the server except for recognized envelope markers.
- `VLT-R04` Deleting a cipher is a soft delete that stamps deleted_date and revision_date; restoring clears deleted_date.
- `VLT-R05` Soft-deleting or restoring a cipher that is already in that state is a safe no-op rather than an error.
- `VLT-R06` Soft-deleting an organization cipher completes any linked security tasks for that cipher.
- `VLT-R07` Editing a personal cipher requires ownership; editing an organization cipher requires confirmed membership plus non-read-only collection access.
- `VLT-R08` Organization cipher access is evaluated through collection-user and collection-group grants on the cipher's collections.
- `VLT-R09` Organization admins can manage ciphers across the organization, bypassing per-collection edit checks when acting as admin.
- `VLT-R10` Assigning a cipher to collections is validated so every target collection belongs to the cipher's organization.
- `VLT-R11` Folders and favorites are per-user organizational metadata orthogonal to cipher content.
- `VLT-R12` Every cipher mutation emits an event record and pushes a sync notification so connected clients converge.

**Stories:**
- `VLT-UC01` [P1] User creates, edits and soft-deletes a personal login (VLT-R01, VLT-R04, VLT-R07)
  - Given a personal cipher, when the owner edits it, then the change is accepted
  - Given the owner deletes it, when soft delete runs, then deleted_date is set and a sync push is emitted
  - Given a different user, when they try to edit it, then permission is denied
- `VLT-UC02` [P1] Member accesses an organization cipher through collections (VLT-R07, VLT-R08)
  - Given a confirmed member with edit access via a collection, when they edit the cipher, then it succeeds
  - Given a member whose only grant is read-only, when they edit, then it is rejected
- `VLT-UC03` [P1] Soft-deleted cipher can be restored (VLT-R04, VLT-R05)
  - Given a soft-deleted cipher, when restore runs, then deleted_date is cleared and revision_date updates
  - Given an already-restored cipher, when restore runs again, then nothing changes
- `VLT-UC04` [P2] Admin assigns an org cipher to collections (VLT-R09, VLT-R10)
  - Given an org cipher, when an admin assigns valid collections, then the cipher becomes visible to those collection members
  - Given a collection from another organization, when assignment is attempted, then it is rejected

## Non-functional
- `NF01` User emails are unique across the system and organization-user emails are unique per organization while invited.
- `NF02` Organization users transition through explicit status guards; invalid transitions throw rather than silently succeeding.
- `NF03` Organization feature flags (UsePolicies, UseSso, UseGroups and similar) gate whether a capability is available to that organization.
- `NF04` Mutating vault and organization operations emit event records and push sync notifications so clients converge.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit cc3ec2b76dd51a28aad9e24c451b5acfd1bc375c on main; coverage is partial and focused on accounts, organizations, collections, policies and vault ciphers.
- `A02` Client-side cryptography is out of scope; encrypted fields are treated as opaque blobs whose semantics are only described where the server enforces structure.
- `A03` Billing and plan internals are out of scope; plan type is referenced only where it changes a business rule such as free-organization admin limits.

## Constraints
- **team**: upstream community (Bitwarden)
- **deadline**: na: continuous release train, no fixed delivery deadline
- **budget_monthly**: na: AGPL open-source codebase; hosting costs borne by self-hosters
- **infra_allowed**: ['relational database (SQL Server, PostgreSQL, MySQL or SQLite via EF Core)', 'redis for cache, rate limiting and notifications', 'linux containers', 'horizontally scaled ASP.NET Core instances sharing database and redis']
- **infra_forbidden**: ['mongodb', 'kafka', 'rabbitmq', 'elasticsearch']

## Technical plan
- **language**: C# on .NET (ASP.NET Core)
- **services**: Api, Identity, Admin, EventsProcessor, Notifications and Billing services in one solution (src/)
- **data_access**: EF Core (Infrastructure.EntityFramework) over SQL Server, PostgreSQL, MySQL or SQLite; Dapper/NPoco repositories for hot paths
- **cache**: Redis via FusionCache backplane and AspNetCoreRateLimit.Redis
- **auth**: custom bearer tokens issued by the Identity service; per-user KDF parameters; TOTP/WebAuthn two-factor providers
- `D01` Vault content is stored as client-side encrypted blobs opaque to the server
  - because: zero-knowledge model keeps plaintext credentials off the server (VLT-R03)
  - rejected: server-side encryption or searchable vault indexes
  - accepted_loss: the server cannot search, audit or recover vault item contents
  - revisit_when: a product requirement needs server-side vault search
- `D02` OrganizationUser lifecycle is a guarded state machine (staged -> invited -> accepted -> confirmed, revocable)
  - because: seat counting, policy enforcement and restore semantics depend on exact prior status (ORG-R01, ORG-R02)
  - rejected: free-form status updates on the membership record
  - accepted_loss: every new status needs explicit transition code and tests
  - revisit_when: membership workflows are redesigned upstream
- `D03` Effective collection access is stored as join rows (CollectionUser, CollectionGroup) with read-only/hide-passwords/manage flags, unioned at read time
  - because: direct plus group-inherited grants must resolve to one permission set per cipher (COL-R08, VLT-R08)
  - rejected: computing access from role matrices at request time
  - accepted_loss: grant changes must update join rows and push sync events
  - revisit_when: collection ACLs grow per-field granularity
- `D04` EF Core with per-provider migration assemblies (SqlServer, Postgres, MySql, Sqlite)
  - because: self-hosters choose their database engine (constraints.infra_allowed)
  - rejected: single-provider Dapper-only data layer
  - accepted_loss: four migration assemblies to keep in sync
  - revisit_when: upstream drops a provider

## Data model
- **User**: id: guid, email: string unique, email_verified: bool, master_password_hash: string, kdf: enum, kdf_iterations: int, kdf_memory: int, kdf_parallelism: int, two_factor_providers: list, security_stamp: string, key: blob, public_key: blob, private_key: blob, signed_public_key: blob, force_password_reset: bool, failed_login_count: int, last_failed_login_date: datetime
  - user_id -> Device (one-to-many)
  - user_id -> AuthRequest (one-to-many)
  - user_id -> OrganizationUser (one-to-many)
  - user_id -> Cipher (one-to-many)
  - user_id -> Folder (one-to-many)
- **Device**: id: guid, user_id: guid, name: string, type: enum, identifier: string
  - user_id -> User (many-to-one)
- **AuthRequest**: id: guid, user_id: guid, type: enum, expires: datetime
  - user_id -> User (many-to-one)
- **Organization**: id: guid, name: string, plan_type: enum, seats: int, enabled: bool, status: enum, use_policies: bool, use_sso: bool, use_groups: bool, use_reset_password: bool, public_key: blob, private_key: blob
  - organization_id -> OrganizationUser (one-to-many)
  - organization_id -> Group (one-to-many)
  - organization_id -> Collection (one-to-many)
  - organization_id -> Policy (one-to-many)
  - organization_id -> Cipher (one-to-many)
- **OrganizationUser**: id: guid, organization_id: guid, user_id: guid, email: string, status: enum, type: enum, key: blob, reset_password_key: blob, permissions: blob, access_secrets_manager: bool
  - organization_id -> Organization (many-to-one)
  - user_id -> User (many-to-one)
  - organization_user_id -> GroupUser (one-to-many)
  - organization_user_id -> CollectionUser (one-to-many)
  - organization_user_id -> PolicyDetails (one-to-many)
- **Group**: id: guid, organization_id: guid, name: string, external_id: string
  - organization_id -> Organization (many-to-one)
  - group_id -> GroupUser (one-to-many)
  - group_id -> CollectionGroup (one-to-many)
- **GroupUser**: group_id: guid, organization_user_id: guid
  - group_id -> Group (many-to-one)
  - organization_user_id -> OrganizationUser (many-to-one)
- **Collection**: id: guid, organization_id: guid, name: string, type: enum, external_id: string, default_user_collection_email: string
  - organization_id -> Organization (many-to-one)
  - collection_id -> CollectionUser (one-to-many)
  - collection_id -> CollectionGroup (one-to-many)
  - collection_id -> CollectionCipher (one-to-many)
- **CollectionUser**: collection_id: guid, organization_user_id: guid, read_only: bool, hide_passwords: bool, manage: bool
  - collection_id -> Collection (many-to-one)
  - organization_user_id -> OrganizationUser (many-to-one)
- **CollectionGroup**: collection_id: guid, group_id: guid, read_only: bool, hide_passwords: bool, manage: bool
  - collection_id -> Collection (many-to-one)
  - group_id -> Group (many-to-one)
- **Policy**: id: guid, organization_id: guid, type: enum, enabled: bool, data_model: json
  - organization_id -> Organization (many-to-one)
- **PolicyDetails**: organization_id: guid, organization_user_id: guid, user_id: guid, status: enum, type: enum
  - organization_id -> Organization (many-to-one)
  - organization_user_id -> OrganizationUser (many-to-one)
  - user_id -> User (many-to-one)
- **PolicyRequirement**: type: enum, exempt_roles: list, exempt_statuses: list, exempt_providers: list
- **Cipher**: id: guid, user_id: guid, organization_id: guid, type: enum, data: blob, key: blob, folders: list, favorites: list, attachments: list, deleted_date: datetime, revision_date: datetime, reprompt: int
  - user_id -> User (many-to-one)
  - organization_id -> Organization (many-to-one)
  - cipher_id -> CollectionCipher (one-to-many)
  - cipher_id -> SecurityTask (one-to-many)
- **Folder**: id: guid, user_id: guid, name: string
  - user_id -> User (many-to-one)
- **CollectionCipher**: collection_id: guid, cipher_id: guid
  - collection_id -> Collection (many-to-one)
  - cipher_id -> Cipher (many-to-one)
- **SecurityTask**: id: guid, cipher_id: guid, type: enum, status: enum, organization_id: guid
  - cipher_id -> Cipher (many-to-one)
  - organization_id -> Organization (many-to-one)

## Contracts
- Contract `account_api` [http] accounts -> bitwarden clients (ACC-R01, ACC-R02, ACC-R04, ACC-R06)
  - idempotency: na: request/response endpoints; mutations carry revision semantics where needed
- Contract `organization_api` [http] organizations -> bitwarden clients -> admin portal (ORG-R01, ORG-R03, ORG-R06, ORG-R09)
  - idempotency: na: request/response endpoints
- Contract `collection_api` [http] collections -> bitwarden clients (COL-R03, COL-R04, COL-R08)
  - idempotency: na: request/response endpoints
- Contract `policy_api` [http] policies -> bitwarden clients -> admin portal (POL-R01, POL-R03, POL-R11)
  - idempotency: na: request/response endpoints
- Contract `vault_sync_api` [http] vault -> bitwarden clients (VLT-R04, VLT-R07, VLT-R10, VLT-R12)
  - idempotency: Cipher mutations are idempotent soft-delete/restore no-ops (VLT-R05)
- Contract `sync_push` [event] vault -> bitwarden clients -> notification pipeline (VLT-R12, NF04)
  - idempotency: Events are recorded per mutation; clients converge by replaying sync on reconnect (NF04)
  - on_failure: Push delivery retries via the notification pipeline; the event record remains for later delivery

---
Gate status: OK
