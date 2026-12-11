# Spec (generated; do not edit)

**Self-hosted team password manager where members share OpenPGP-encrypted secrets through resources, groups and owner-managed permissions.**  (size M)

**Users:** user: Organization member who creates, edits, shares and reads secrets according to permissions; admin: Organization administrator who manages users, activates accounts and deletes groups; group_manager: User flagged as manager of a group, managing that group's members

**Scope:** Resource entities holding metadata plus per-recipient encrypted secret payloads; Secret revisions, resource types, favorites and password expiration; Share permissions of type READ, UPDATE and OWNER granted to users or groups; Group membership with manager flag and ownership-transfer delete flow; OpenPGP public key registration and server-side validation rules; User lifecycle: admin creation, activation, deactivation, recovery and soft delete

**Out of scope:** Authentication internals (JWT issuance, session cookies, MFA and WebAuthn plugins); Pro/EE-only features such as folders, SSO, SCIM and directory sync; V5 metadata encryption internals and metadata key rotation; Email notification, digest and digest-scheduling plugin behavior; Browser extension, desktop and mobile clients

## resources (RES) - Resource entities that carry metadata and one encrypted secret payload per recipient user, plus revisions, types, favorites and expiration.
- **Resource**: id, name, resourceTypeId, metadataKeyId, metadataKeyType, expired, deleted, created, modified
- **Secret**: id, resourceId, userId, data, secretRevisionId, createdBy, modifiedBy
- **SecretRevision**: id, resourceId, userId, data, created
- **ResourceType**: id, name, definitionSlug, deleted
- **Favorite**: id, userId, foreignKey, foreignModel, created
- States Resource: active -> expired -> deleted
- `RES-R01` A resource stores only metadata (name, username, URI, description, resource type and metadata key reference); encrypted payloads live in Secret rows.
- `RES-R02` Each Secret belongs to exactly one resource and one user, so the server keeps one current encrypted secret copy per recipient user.
- `RES-R03` Secret data is an OpenPGP-encrypted armored message addressed to the recipient's public key; the API never handles plaintext secret content.
- `RES-R04` Every secret write also records a SecretRevision preserving the encrypted payload history of the resource.
- `RES-R05` A ResourceType definition constrains which secret metadata fields are required, optional or forbidden for that type.
- `RES-R06` A resource may carry an expiration date; once it passes, the resource is flagged expired until its secret is refreshed.
- `RES-R07` Updating a resource requires UPDATE permission, resolved as the highest permission held directly or through group membership.
- `RES-R08` Deleting a resource is a soft delete requiring UPDATE permission; username, URI and description are nulled and secrets, revisions, permissions and favorites are removed.
- `RES-R09` Creating a resource automatically grants its creator an OWNER permission on it.
- `RES-R10` When the resource-types feature is disabled, only the default resource type may be assigned to resources.
- `RES-R11` Favorites are per-user bookmarks on readable resources and are removed together with the resource.
- `RES-R12` When secrets are deleted because an access path was revoked, the resource expiration state is recomputed.

**Stories:**
- `RES-UC01` [P1] Member creates a resource with an encrypted secret for themselves and invited recipients (RES-R01, RES-R02, RES-R03, RES-R09)
  - Given a member with a valid OpenPGP key, when they create a resource with secrets for two recipients, then one Secret row per recipient is stored and the creator gets an OWNER permission
  - Given a resource payload containing plaintext, when it is stored, then only the armored encrypted message is persisted
- `RES-UC02` [P1] Member updates a resource secret (RES-R04, RES-R07)
  - Given a member with UPDATE permission, when they submit a new secret, then the current secret is replaced and a new SecretRevision is recorded
  - Given a member with only READ permission, when they try to update the resource, then the request is rejected
- `RES-UC03` [P1] Member deletes a resource (RES-R08)
  - Given a member with UPDATE permission, when they delete a resource, then it is soft deleted, its sensitive fields are nulled and its secrets, permissions and favorites are removed
  - Given a member without UPDATE permission, when they try to delete, then the resource cannot be deleted
- `RES-UC04` [P2] Resource past its expiration date is flagged (RES-R06, RES-R12)
  - Given a resource whose expiration date has passed, when resources are listed, then it is flagged expired
  - Given the last secret of an expired resource is removed, when expiration is recomputed, then the flag reflects the remaining secrets
- `RES-UC05` [P2] Member bookmarks a resource as favorite (RES-R11)
  - Given a member who can read a resource, when they favorite it, then it appears in their favorites list and disappears when the resource is deleted
- `RES-UC06` [P3] Revoking access removes the recipient's secret copy (RES-R02, RES-R12)
  - Given a user whose only access to a resource is revoked, when the permission is deleted, then their Secret row for that resource is removed

## sharing (SHR) - Permission grants that control who can read, update or own a resource, addressed to individual users or whole groups.
- **Permission**: id, aco, acoForeignKey, aro, aroForeignKey, type, created, modified
- `SHR-R01` Permission type is a bitmask where READ grants read access, UPDATE grants read and edit, and OWNER grants everything including permission management.
- `SHR-R02` The access control object is a resource (folders when that plugin is enabled); the access request object is a user or a group.
- `SHR-R03` Effective access is the highest permission type found across direct user grants and every group the user belongs to.
- `SHR-R04` Only an OWNER of the resource may change its permissions, meaning grant, revoke or change the type of access.
- `SHR-R05` After any permission change at least one OWNER grant must remain on the resource; removing the last owner is rejected.
- `SHR-R06` A permission is unique per access object, request object and target resource; duplicates are rejected.
- `SHR-R07` Updating a permission can only change its type; setting the delete flag removes the permission row entirely with no soft delete.
- `SHR-R08` Group grants take effect through membership resolution at query time, so adding or removing members needs no permission rewrite.
- `SHR-R09` When the last access path to a resource secret is removed for a user, that user's secret copy for the resource is cleaned up.
- `SHR-R10` Permissions granted to a user or group are removed when that user or group is deleted.

**Stories:**
- `SHR-UC01` [P1] Owner shares a resource read-only with a colleague (SHR-R01, SHR-R04, SHR-R06)
  - Given an OWNER of a resource, when they grant READ to another user, then the colleague can read but not update the resource
  - Given a user with only UPDATE permission, when they try to grant access, then the request is rejected
- `SHR-UC02` [P1] Owner shares a resource with a whole group (SHR-R02, SHR-R03, SHR-R08)
  - Given an OWNER, when they grant UPDATE to a group, then every current and future member of that group gets update access
  - Given a user in two groups with READ and UPDATE grants, when they access the resource, then the UPDATE permission wins
- `SHR-UC03` [P1] Owner revokes access without orphaning the resource (SHR-R05, SHR-R07, SHR-R09)
  - Given a resource with a single OWNER, when the owner tries to delete that permission, then the change is rejected
  - Given a user losing their last access path, when the permission is deleted, then their secret copy is removed
- `SHR-UC04` [P2] Owner downgrades another owner to updater (SHR-R01, SHR-R05)
  - Given two owners on a resource, when one owner is downgraded to UPDATE, then the resource still has one OWNER and the downgrade succeeds
- `SHR-UC05` [P2] Duplicate grant is rejected (SHR-R06)
  - Given an existing READ grant to a user, when the same grant is submitted again, then it is rejected as a duplicate

## groups (GRP) - Groups of organization members with a manager flag, used as access request objects for resource sharing and deletable only after ownership transfer.
- **Group**: id, name, deleted, created, modified
- **GroupUser**: id, groupId, userId, isAdmin, created
- States Group: active -> deleted
- `GRP-R01` Each group membership carries an is_admin flag; flagged members are group managers allowed to manage that group.
- `GRP-R02` Only organization admins or group managers may create, rename, change members or delete a group; regular members only read groups they belong to.
- `GRP-R03` A group cannot be deleted while it is the sole OWNER of shared content; the API returns the list of blocking resources.
- `GRP-R04` Before deletion, ownership of each blocking resource may be transferred by promoting the listed permission ids to OWNER; the transfer must cover exactly the blocking set.
- `GRP-R05` Deleting a group removes its permissions, deletes secrets accessible only through that group and expires the affected resources.
- `GRP-R06` Groups are soft-deleted and disappear from listings; a deleted group cannot receive new permissions or members.
- `GRP-R07` A user who is the sole manager of a non-empty group cannot be removed from it until another manager exists.
- `GRP-R08` Removing a member immediately revokes all access that member had only through that group.
- `GRP-R09` A group manager may add and remove members including other managers; the organization admin bypasses manager checks.
- `GRP-R10` Secrets are deleted on group removal only when no other access path to the resource remains for their recipients.

**Stories:**
- `GRP-UC01` [P1] Admin creates a group and adds members (GRP-R01, GRP-R02)
  - Given an admin, when they create a group and add a member flagged as manager, then the member can manage the group's membership
  - Given a regular member, when they try to add another member, then the request is rejected
- `GRP-UC02` [P1] Resource shared with a group reaches current and future members (GRP-R08, SHR-R08)
  - Given a resource shared UPDATE with a group, when a member is added, then they gain update access without any permission rewrite
  - Given a member removed from the group, when they access the resource, then access granted only through that group is gone
- `GRP-UC03` [P1] Admin deletes a group that solely owns shared resources (GRP-R03, GRP-R04, GRP-R05)
  - Given a group that is sole OWNER of a resource, when deletion is attempted, then it is rejected listing the blocking resources
  - Given ownership transferred to permission ids covering all blockers, when the group is deleted, then deletion succeeds and affected secrets are cleaned
- `GRP-UC04` [P2] Sole manager cannot leave a non-empty group (GRP-R07)
  - Given a group whose only manager is user A with other members, when A is removed, then the removal is rejected until another manager is assigned
- `GRP-UC05` [P2] Group manager manages members without org admin rights (GRP-R02, GRP-R09)
  - Given a group manager, when they promote another member to manager, then that member gains manager rights on the group only

## gpg-keys (KEY) - OpenPGP public keys registered per user, validated server-side before being used to encrypt secrets for that user.
- **Gpgkey**: id, userId, armoredKey, bits, uid, keyId, fingerprint, type, expires, keyCreated, deleted
- States Gpgkey: active -> deleted
- `KEY-R01` Each user registers their own OpenPGP keypair; the server stores only the public key and private key material stays client-side.
- `KEY-R02` An armored key must parse as exactly one OpenPGP public key; blobs containing multiple main key packets are rejected.
- `KEY-R03` The key algorithm must be a supported OpenPGP algorithm; strict mode additionally rejects legacy DSA and ElGamal algorithms.
- `KEY-R04` RSA keys must be at least 2048 bits; strict mode requires 3072 or 4096 bits following ANSSI and CURE53 recommendations.
- `KEY-R05` The key fingerprint and key id must match their expected formats; short key ids pass only as a sanity check.
- `KEY-R06` A key must not be created in the future, must not be expired and must not be revoked to encrypt new secrets.
- `KEY-R07` By default a user key must not carry an expiration date; keys that include one are rejected.
- `KEY-R08` Armored keys with an extra break line before the end block are rejected due to gopenpgp compatibility issues.
- `KEY-R09` A user may rotate keys by registering a new key while old keys remain available to decrypt historical secrets.
- `KEY-R10` The server uses a dedicated configured key pair for server-side OpenPGP operations; its fingerprint comes from configuration, not from users.

**Stories:**
- `KEY-UC01` [P1] User registers their public key during account setup (KEY-R01, KEY-R02, KEY-R06)
  - Given a user completing registration, when they submit a valid armored public key, then the key is stored with its fingerprint, key id and metadata
  - Given an armored blob with two keys, when it is submitted, then registration is rejected
- `KEY-UC02` [P1] Server rejects weak or non-compliant keys (KEY-R03, KEY-R04, KEY-R05, KEY-R07, KEY-R08)
  - Given an RSA 1024 key, when it is submitted, then registration is rejected for insufficient size
  - Given a key created tomorrow, when it is submitted, then registration is rejected
  - Given a key carrying an expiry date, when default rules apply, then registration is rejected
- `KEY-UC03` [P2] User rotates to a new key (KEY-R09)
  - Given a user with an existing key, when they register a new one, then the new key becomes current and old secrets remain decryptable with the old key
- `KEY-UC04` [P3] Revoked key cannot encrypt new secrets (KEY-R06)
  - Given a revoked key, when it is submitted for use, then it fails validation as not usable for new encryptions

## users (USR) - User accounts with roles, activation state, profiles and the admin-driven lifecycle of creation, recovery, deactivation and deletion.
- **User**: id, username, roleId, active, profileId, lastLoggedIn, created, modified, deleted
- **Profile**: id, firstName, lastName, userId, created, modified
- States User: active -> disabled -> deleted
- `USR-R01` The username is the login email and must be unique among non-deleted users; comparison is case-insensitive by default.
- `USR-R02` Roles are ordered root, admin, user and guest; only admins create users and change roles, and guests may only recover their own account.
- `USR-R03` Only active and non-deleted users can authenticate; admins can activate and deactivate accounts.
- `USR-R04` Account recovery is triggered by an admin for a user who lost key access, and the requester must be logged out so only a guest session can start it.
- `USR-R05` Deleting a user is a soft delete that also marks the user's GPG keys deleted, deletes resources solely owned by the user and deletes groups where the user is the only member.
- `USR-R06` A user who is the sole manager of a non-empty group cannot be deleted or deactivated until another manager is assigned.
- `USR-R07` Profile first and last name are required and displayed to permitted viewers; the raw username is not used as a display name.
- `USR-R08` The last login timestamp is refreshed on each successful authentication.
- `USR-R09` Deactivation keeps the user data but blocks sign-in; deactivated users are hidden from active listings.
- `USR-R10` Users can update their own profile but cannot change their own role; role changes are admin-only.

**Stories:**
- `USR-UC01` [P1] Admin creates a new user account (USR-R01, USR-R02, USR-R03)
  - Given an admin, when they create a user with a unique email, then the account exists in inactive state until the user completes setup
  - Given a taken username among non-deleted users, when creation is attempted, then it is rejected
- `USR-UC02` [P1] User completes registration with profile and key (USR-R03, USR-R07, KEY-R01)
  - Given a pending user, when they set their profile and register an OpenPGP key, then the account becomes active and can sign in
  - Given an inactive account, when the user tries to authenticate, then access is denied
- `USR-UC03` [P1] Admin deactivates a departing member (USR-R03, USR-R09)
  - Given an active user, when an admin deactivates them, then they keep their data but cannot sign in
- `USR-UC05` [P1] Admin deletes a user account (USR-R05, USR-R06)
  - Given a user who solely owns resources, when they are deleted, then those resources are deleted and groups where they are the only member are removed
  - Given a user who is sole manager of a non-empty group, when deletion is attempted, then it is blocked until another manager exists
- `USR-UC04` [P2] User recovers access after losing their private key (USR-R02, USR-R04)
  - Given an admin and a user who lost their key, when recovery is triggered while the requester is logged out, then the user can re-register a new key
  - Given a logged-in session, when recovery is attempted, then it is rejected because only guests may recover

## Non-functional
- `NF01` Secret payloads are OpenPGP-encrypted end to end; the API stores and returns only armored ciphertext addressed to each recipient key.
- `NF02` Queries must work on MySQL 5.7/8, MariaDB >= 10.4 and PostgreSQL > 14.
- `NF03` Access checks resolve group membership at query time, so membership changes take effect without rewriting stored permissions.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream passbolt_api at commit 8728129 on master; coverage is partial (resources, sharing, groups, GPG keys, users).
- `A02` Only core and community-edition behaviors are described; enterprise-edition plugins are excluded.

## Constraints
- **team**: na: upstream open-source project (AGPL-3.0), community-maintained
- **deadline**: na: no deadline; self-hosted single-organization appliance
- **budget_monthly**: na: single PHP host plus a SQL database; cost is operator infrastructure
- **infra_allowed**: ['PHP with CakePHP 5', 'MySQL/MariaDB or PostgreSQL (cross-database SQL)', 'OpenPGP end-to-end encryption; server stores armored ciphertext only', 'GnuPG server key for server-side OpenPGP operations', 'SMTP or sendmail for the email queue plugin', 'Apache/Nginx web server']
- **infra_forbidden**: ['Kubernetes orchestration', 'Kafka event streaming', 'microservices decomposition', 'service mesh']

## Technical plan
- **backend**: PHP with CakePHP 5 REST API
- **database**: MySQL/MariaDB or PostgreSQL with cross-database SQL
- **crypto**: OpenPGP end-to-end; per-recipient armored ciphertext plus a server GnuPG key
- **auth**: JWT sessions issued by the API (auth internals out of scope)
- **mail**: lorenzo/cakephp-email-queue plugin for queued email
- **plugins**: PassboltCe feature plugins under plugins/
- `D01` Encrypt every secret per-recipient with OpenPGP and store only ciphertext server-side
  - because: NF01 requires the API to never handle plaintext; per-recipient Secret rows map permissions to keys (constraints.infra_allowed)
  - rejected: server-side encryption with a master key
  - accepted_loss: losing all recipient keys makes secrets unrecoverable; rotation needs client-side key management
  - revisit_when: the V5 metadata encryption model lands upstream
- `D02` Resolve permissions at query time from direct user and group grants
  - because: NF03 makes membership changes effective without rewriting stored permissions
  - rejected: materialized per-user permission tables
  - accepted_loss: every read pays a group-membership join
  - revisit_when: query latency forces caching upstream
- `D03` Keep resources metadata-only and push secret payloads into per-user Secret rows
  - because: RES-R01 and RES-R02 separate searchable metadata from encrypted blobs so listing never decrypts
  - rejected: a single encrypted blob per resource
  - accepted_loss: N secret rows per resource and per-recipient writes on every share
  - revisit_when: secret storage moves to a different envelope upstream

## Data model
- **Gpgkey**: id, userId, armoredKey, bits, uid, keyId, fingerprint, type, expires, keyCreated, deleted
  - userId -> User (many-to-one)
- **Group**: id, name, deleted, created, modified
- **GroupUser**: id, groupId, userId, isAdmin, created
  - groupId -> Group (many-to-one)
  - userId -> User (many-to-one)
- **Resource**: id, name, resourceTypeId, metadataKeyId, metadataKeyType, expired, deleted, created, modified
  - resourceTypeId -> ResourceType (many-to-one)
  - metadataKeyId -> Gpgkey (many-to-one)
- **Secret**: id, resourceId, userId, data, secretRevisionId, createdBy, modifiedBy
  - resourceId -> Resource (many-to-one)
  - userId -> User (many-to-one)
  - secretRevisionId -> SecretRevision (many-to-one)
- **SecretRevision**: id, resourceId, userId, data, created
  - resourceId -> Resource (many-to-one)
  - userId -> User (many-to-one)
- **ResourceType**: id, name, definitionSlug, deleted
- **Favorite**: id, userId, foreignKey, foreignModel, created
  - userId -> User (many-to-one)
  - foreignKey -> Resource (many-to-one)
- **Permission**: id, aco, acoForeignKey, aro, aroForeignKey, type, created, modified
  - acoForeignKey -> Resource (many-to-one)
- **User**: id, username, roleId, active, profileId, lastLoggedIn, created, modified, deleted
  - profileId -> Profile (many-to-one)
- **Profile**: id, firstName, lastName, userId, created, modified
  - userId -> User (many-to-one)

## Contracts
- Contract `secrets-api` [http] resources -> Passbolt clients (RES-R01, RES-R02, RES-R03, RES-R04, RES-R07, RES-R08)
  - idempotency: secret writes are revisioned; replaying the same revision converges
- Contract `sharing-api` [http] sharing -> Passbolt clients (SHR-R01, SHR-R03, SHR-R04, SHR-R05, SHR-R06, SHR-R09)
  - idempotency: a permission is unique per aco, aro and resource; re-granting converges (SHR-R06)
- Contract `group-membership` [http] groups -> sharing (GRP-R01, GRP-R08, GRP-R09, SHR-R08)
  - idempotency: membership add and remove are idempotent; access revokes immediately on removal
- Contract `gpg-key-registration` [http] gpg-keys -> Passbolt clients (KEY-R01, KEY-R02, KEY-R04, KEY-R06, KEY-R07, KEY-R09)
  - idempotency: re-registering the same key converges; rotation adds a new key while old keys stay for decryption
- Contract `user-lifecycle-api` [http] users -> Passbolt clients (USR-R01, USR-R02, USR-R03, USR-R05, USR-R06, USR-R09)
  - idempotency: activation, deactivation and soft delete are idempotent state flags

---
Gate status: OK
