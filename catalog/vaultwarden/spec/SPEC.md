# Spec (generated; do not edit)

**Self-hosted password manager server where users store encrypted vault items and share them through organizations, sends and emergency access.**  (size M)

**Users:** user: Account owner with a personal vault; org_owner: Organization owner with full control over collections and members; org_admin: Organization administrator managing collections and members; org_member: Organization member consuming shared vault items; recipient: Anonymous receiver of a send link or an emergency access grantee

**Scope:** vault items lifecycle including trash and restore; organizations, collections, membership states and roles; ephemeral sharing through sends with expiry and access limits; emergency access grants with wait-time approval workflow

**Out of scope:** client-side encryption implementation and key derivation (server stores opaque blobs); two-factor authentication providers and SSO; attachments storage backends; admin panel, SMTP and push notification infrastructure; icons, breach reports and password health analytics

## vault (VLT) - Personal vault items (ciphers), folders, trash and restore.
- **Cipher**: uuid, user_uuid, organization_uuid, key, atype, name, notes, fields, data, password_history, reprompt, deleted_at, created_at, updated_at
- **Folder**: uuid, user_uuid, name
- **Attachment**: id, cipher_uuid, file_name, size, akey
- States Cipher: active -> trashed -> restored | purged
- `VLT-R01` A cipher belongs either to a user or to an organization, never both — moving a cipher to an organization clears its user ownership and folder assignment.
- `VLT-R02` Deleting a cipher moves it to trash by setting deleted_at; only a second delete on an already trashed cipher destroys it permanently.
- `VLT-R03` Restoring a cipher clears deleted_at and returns it to the active vault.
- `VLT-R04` Trashed ciphers are permanently purged by a scheduled job after the configured auto-delete days; zero disables the purge entirely.
- `VLT-R05` Permanent deletion cascades to attachments, folder assignments, collection assignments and favorites in the same operation.
- `VLT-R06` A cipher marked with master password reprompt requires the user to re-authenticate before viewing its secrets, enforced with reprompt type password.
- `VLT-R07` Password history entries are stored encrypted as part of the cipher payload; the server never inspects their contents.
- `VLT-R08` Purging the personal vault deletes every cipher and folder of the user in one irreversible operation requiring re-authentication.
- `VLT-R09` Folders belong to a single user and deleting a folder does not delete its ciphers — they become unorganized.

**Stories:**
- `VLT-UC01` [P1] User stores a new login cipher in the personal vault (VLT-R01)
  - Given an encrypted payload, when the user creates the cipher, then it is stored opaque and linked to the user
- `VLT-UC02` [P1] User trashes a cipher, restores it, then deletes it for good (VLT-R02, VLT-R03, VLT-R05)
  - Given an active cipher, when the user deletes it, then it moves to trash and disappears from the default vault listing
  - Given a trashed cipher, when the user restores it, then it returns to the active vault
  - Given a trashed cipher, when the user deletes it again, then it is permanently destroyed with its attachments
- `VLT-UC03` [P2] Scheduled job purges old trashed ciphers (VLT-R04)
  - Given trash auto-delete set to 30 days, when a cipher has been trashed for 31 days and the job runs, then it is permanently purged
  - Given auto-delete set to zero, when the job runs, then nothing is purged
- `VLT-UC04` [P2] User moves a cipher into an organization (VLT-R01)
  - Given a personal cipher in a folder, when it is shared to an organization, then its folder assignment and user ownership are cleared
- `VLT-UC05` [P3] User purges the whole vault before deleting the account (VLT-R08)
  - Given a vault with ciphers and folders, when the user purges it, then everything is permanently removed in one operation

## sharing (SHR) - Organizations, collections and membership lifecycle for shared vault access.
- **Organization**: uuid, name, billing_email
- **Membership**: uuid, user_uuid, org_uuid, status, atype, access_all, external_id, activated_date
- **Collection**: uuid, org_uuid, name, external_id
- **CollectionCipher**: cipher_uuid, collection_uuid
- **Group**: uuid, org_uuid, name, access_all, external_id
- States Membership: invited -> accepted -> confirmed | revoked -> reactivated
- `SHR-R01` Membership status flows invited to accepted to confirmed; only confirmed members count as active for access decisions.
- `SHR-R02` Revoking a membership subtracts nothing — it stores the revoked state by offsetting the status with a 128 delta, so re-activating restores exactly the previous status.
- `SHR-R03` Membership roles are owner, admin, user, the legacy manager (reported to clients as custom) and custom.
- `SHR-R04` Only owners and admins can manage collections and members; a user role member cannot invite or revoke anyone.
- `SHR-R05` An organization must always keep at least one confirmed owner — the last owner cannot be revoked, demoted or removed.
- `SHR-R06` Members with access_all see every collection of the organization; without it, access is granted per collection directly or through groups.
- `SHR-R07` A cipher shared into multiple collections inherits the union of their permissions — the most permissive access wins.
- `SHR-R08` Removing a member deletes their access to organization ciphers but never deletes the ciphers themselves.
- `SHR-R09` Collections belong to exactly one organization and deleting a collection removes its cipher assignments without deleting the ciphers.
- `SHR-R10` Only confirmed members can be granted access to new collections; invited or accepted memberships hold no effective permissions.

**Stories:**
- `SHR-UC01` [P1] Owner invites a member who accepts and gets confirmed (SHR-R01)
  - Given an invitation, when the user accepts, then the membership is accepted but still without access until confirmed
  - Given an accepted membership, when the owner confirms it, then the member gains access to granted collections
- `SHR-UC02` [P1] Owner revokes and later reactivates a member (SHR-R02)
  - Given a confirmed member, when the owner revokes them, then access is suspended immediately
  - Given a revoked member previously confirmed, when reactivated, then they return directly to confirmed status
- `SHR-UC03` [P1] Member without access_all only sees assigned collections (SHR-R06, SHR-R07)
  - Given a member assigned to collection A only, when they sync, then ciphers of collection B are absent
  - Given a cipher in collections A and B, when the member can edit in B but not A, then they can edit the cipher
- `SHR-UC04` [P2] The last owner cannot leave the organization ownerless (SHR-R05)
  - Given a single confirmed owner, when anyone tries to revoke or remove them, then the operation is rejected
- `SHR-UC05` [P3] Admin deletes an obsolete collection (SHR-R09)
  - Given a collection with ciphers, when the admin deletes it, then the ciphers survive unassigned

## sends (SND) - Ephemeral sharing of text or files through expiring, access-limited public links.
- **Send**: uuid, user_uuid, name, notes, atype, auth_type, data, akey, password_hash, max_access_count, access_count, emails, expiration_date, deletion_date, disabled, hide_email, creation_date, revision_date
- States Send: active -> expired | exhausted | disabled | deleted (all terminal and externally indistinguishable)
- `SND-R01` Sends are text or file type; the auth type is one of email OTP, password or none.
- `SND-R02` The deletion date is mandatory and can never be more than 31 days in the future.
- `SND-R03` A send is accessible only while not disabled, not past its expiration date, not past its deletion date and below its maximum access count.
- `SND-R04` Every access increments the access counter; when the counter reaches max access count the send becomes permanently inaccessible.
- `SND-R05` Accessing an inaccessible or non-existent send returns the same 404 response, so outsiders cannot probe which sends exist.
- `SND-R06` Password-protected sends store only the password hash with salt and iteration count, never the plaintext password.
- `SND-R07` Email-protected sends require a one-time code sent to the recipient email before the content is revealed.
- `SND-R08` Send contents remain client-encrypted — the server stores the opaque payload and the encryption key never leaves the client link fragment.
- `SND-R09` When hide email is enabled, the sender email is never exposed to recipients.
- `SND-R10` File sends expose the file only through the file access endpoint after access registration, and each download counts as an access.
- `SND-R11` A scheduled purge permanently deletes sends past their deletion date.

**Stories:**
- `SND-UC01` [P1] User shares a secret text with a 7-day link (SND-R02, SND-R03, SND-R05)
  - Given a send with deletion date in 7 days, when a recipient opens it in time, then the content is revealed
  - Given the same send after 8 days, when the recipient opens it, then the response is the same 404 as if it never existed
- `SND-UC02` [P1] Send with max access count burns after the limit (SND-R04, SND-R05)
  - Given a send with max access count 1, when the first recipient accesses it, then the content is revealed and the counter is one
  - Given the same send, when a second access is attempted, then it answers 404
- `SND-UC03` [P2] Recipient unlocks a password-protected send (SND-R06)
  - Given a password send, when the recipient provides the correct password, then access is granted
  - Given the stored data, when an attacker reads the database, then only the salted hash is visible
- `SND-UC04` [P2] Email-restricted send verifies the recipient identity (SND-R07)
  - Given an email-protected send, when the recipient requests access, then a one-time code is emailed and required before reveal
- `SND-UC05` [P3] Cleanup job removes sends past deletion date (SND-R11)
  - Given a send whose deletion date passed, when the purge job runs, then the send and its file are permanently removed

## emergency-access (EMA) - Emergency access grants letting a trusted contact view or take over a vault after a wait period.
- **EmergencyAccess**: uuid, grantor_uuid, grantee_uuid, email, key_encrypted, atype, status, wait_time_days, recovery_initiated_at, last_notification_at, created_at
- States EmergencyAccess: invited -> accepted -> confirmed -> recovery_initiated -> recovery_approved
- `EMA-R01` The grant type is either view (read-only access to the grantor vault) or takeover (the grantee can reset the grantor master password).
- `EMA-R02` The wait time is bounded between 1 and 90 days inclusive; values outside the range are rejected.
- `EMA-R03` The grant lifecycle is invited, accepted, confirmed, recovery initiated, recovery approved — access is only usable in the final state.
- `EMA-R04` When the grantee requests recovery, the grantor is notified and the wait time starts counting.
- `EMA-R05` A scheduled job auto-approves recoveries whose wait time elapsed without the grantor rejecting — silence means consent.
- `EMA-R06` The grantor can explicitly approve a recovery before the wait time ends, shortening the wait.
- `EMA-R07` The grantor can reject or revoke the grant at any point before approval, immediately ending the process.
- `EMA-R08` The grantor key encrypted for the grantee is stored on the grant record, so access never requires the grantor plaintext password.
- `EMA-R09` The grantor is notified by email when recovery is initiated and again when it is auto-approved.

**Stories:**
- `EMA-UC01` [P1] User designates a trusted contact for emergency view access (EMA-R01, EMA-R02, EMA-R03)
  - Given an invite with wait time 7 days, when the invitee accepts and the grantor confirms, then the grant is ready for recovery requests
  - Given an invite with wait time zero, when it is submitted, then validation rejects it
- `EMA-UC02` [P1] Grantee requests recovery and the wait time lapses unanswered (EMA-R04, EMA-R05, EMA-R09)
  - Given a confirmed grant, when the grantee requests recovery, then the grantor is notified and the timer starts
  - Given the wait time elapsed without rejection, when the timeout job runs, then the recovery becomes approved and the grantor is notified again
- `EMA-UC03` [P1] Grantor rejects a malicious recovery request in time (EMA-R07)
  - Given a recovery initiated, when the grantor rejects it before the deadline, then the grantee never gains access
- `EMA-UC04` [P2] Grantor approves a legitimate request immediately (EMA-R06)
  - Given a recovery initiated with a 30-day wait, when the grantor approves on day one, then access is granted without waiting
- `EMA-UC05` [P2] Takeover grantee resets the grantor password after approval (EMA-R01, EMA-R08)
  - Given an approved takeover grant, when the grantee completes the takeover, then access uses the stored encrypted key without ever seeing the grantor password

## Non-functional
- `NF01` The server never sees plaintext vault data — item payloads are opaque client-encrypted blobs validated only for structure.
- `NF02` Inaccessible or non-existent sends are indistinguishable — both return the same 404 response to avoid information leakage.
- `NF03` Every mutating vault operation bumps the user revision so sync clients converge.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit 388b74e on main; coverage is partial (vault, sharing, sends and emergency access core).
- `A02` Vaultwarden is a Rust reimplementation of the Bitwarden API; rules describe what this server enforces, not what upstream Bitwarden does.

## Constraints
- **team**: na: upstream is a community project led by dani-garcia; the catalog team maintains this spec
- **deadline**: na: ongoing catalog curation with no fixed deadline
- **budget_monthly**: na: single-container self-hosted deployment, no paid services required
- **infra_allowed**: ['single Rust binary or Docker/Podman container', 'SQLite database file in a mounted volume (default build)', 'optional MySQL or PostgreSQL database via Diesel feature flags', 'SMTP server for transactional email (invites, emergency access, send OTP)', 'reverse proxy with TLS termination']
- **infra_forbidden**: ['mandatory external database', 'Kubernetes operator as a requirement', 'hosted SaaS control plane']

## Technical plan
- **language**: Rust
- **framework**: Rocket 0.5 web framework with WebSocket support for live sync
- **database**: Diesel ORM; SQLite bundled by default, MySQL/PostgreSQL optional cargo features
- **crypto**: server stores opaque client-encrypted blobs; only send passwords and emergency-access keys are server-hashed
- **jobs**: in-process scheduled jobs (purge sends, purge trash, auto-approve emergency access)
- **deployment**: single binary or official Docker/Podman image
- `D01` Rust + Rocket + Diesel single binary instead of the upstream PHP/Laravel stack
  - because: Vaultwarden is a reimplementation of the Bitwarden API in Rust for lightweight self-hosting; constraints allow a single container with optional DB
  - rejected: Porting the PHP Bitwarden server codebase
  - accepted_loss: Smaller contributor ecosystem and fewer batteries-included features
  - revisit_when: API surface growth outpaces what Rocket and Diesel express cleanly
- `D02` Zero-knowledge storage: all vault payloads are opaque client-encrypted blobs
  - because: NF01 means the server validates structure only; VLT rules never inspect cipher contents
  - rejected: Server-side encryption with recoverable keys or searchable fields
  - accepted_loss: No server-side search, indexing or breach analytics over vault data
  - revisit_when: Client-side key management adds server-assisted features
- `D03` SQLite bundled as the default database with MySQL/PostgreSQL behind feature flags
  - because: Zero-config installs are the project's main adoption path; constraints forbid a mandatory external DB
  - rejected: Requiring Postgres/MySQL for every deployment
  - accepted_loss: SQLite write concurrency limits under heavy multi-user load
  - revisit_when: Production deployments report lock contention on the default backend
- `D04` Compact status encodings (128-offset membership revoke, identical 404 for missing/inaccessible sends)
  - because: SHR-R02 preserves prior membership state without extra columns; NF02/SND-R05 make send enumeration impossible
  - rejected: Explicit state columns and distinct error responses
  - accepted_loss: Status math is opaque and must be documented for API consumers
  - revisit_when: Upstream Bitwarden API changes its status encoding

## Data model
- **Cipher**: uuid: string pk, user_uuid: fk user (no User entity in scope), organization_uuid: fk Organization, key: string, atype: enum, name: string, notes: text, fields: json, data: opaque blob, password_history: json encrypted, reprompt: enum, deleted_at: timestamp nullable, created_at: timestamp, updated_at: timestamp
  - organization_uuid -> Organization (many-to-one)
  - cipher_uuid -> Attachment (one-to-many)
  - cipher_uuid -> CollectionCipher (one-to-many)
- **Folder**: uuid: string pk, user_uuid: fk user, name: string
- **Attachment**: id: integer pk, cipher_uuid: fk Cipher, file_name: string, size: integer, akey: string
  - cipher_uuid -> Cipher (many-to-one)
- **Organization**: uuid: string pk, name: string, billing_email: string
  - org_uuid -> Membership (one-to-many)
  - org_uuid -> Collection (one-to-many)
  - org_uuid -> Group (one-to-many)
  - organization_uuid -> Cipher (one-to-many)
- **Membership**: uuid: string pk, user_uuid: fk user, org_uuid: fk Organization, status: integer encoded, atype: enum owner|admin|user|manager|custom, access_all: boolean, external_id: string, activated_date: timestamp
  - org_uuid -> Organization (many-to-one)
- **Collection**: uuid: string pk, org_uuid: fk Organization, name: string, external_id: string
  - org_uuid -> Organization (many-to-one)
  - collection_uuid -> CollectionCipher (one-to-many)
- **CollectionCipher**: cipher_uuid: fk Cipher, collection_uuid: fk Collection
  - cipher_uuid -> Cipher (many-to-one)
  - collection_uuid -> Collection (many-to-one)
- **Group**: uuid: string pk, org_uuid: fk Organization, name: string, access_all: boolean, external_id: string
  - org_uuid -> Organization (many-to-one)
- **Send**: uuid: string pk, user_uuid: fk user, name: string, notes: text, atype: enum text|file, auth_type: enum none|password|email, data: opaque blob, akey: string, password_hash: string, max_access_count: integer, access_count: integer, emails: list, expiration_date: timestamp, deletion_date: timestamp max 31d, disabled: boolean, hide_email: boolean, creation_date: timestamp, revision_date: timestamp
- **EmergencyAccess**: uuid: string pk, grantor_uuid: fk user, grantee_uuid: fk user, email: string, key_encrypted: blob, atype: enum view|takeover, status: enum invited|accepted|confirmed|recovery_initiated|recovery_approved, wait_time_days: integer 1-90, recovery_initiated_at: timestamp, last_notification_at: timestamp, created_at: timestamp

## Contracts
- Contract `vault_sync_api` [http] bitwarden_clients -> vault (VLT-R01, VLT-R02, VLT-R03, VLT-R05, VLT-R06)
  - idempotency: every mutation bumps user revision (NF03) so sync clients converge; deletes are two-phase trash then purge (VLT-R02)
- Contract `organization_api` [http] bitwarden_clients -> sharing (SHR-R01, SHR-R02, SHR-R04, SHR-R05, SHR-R06, SHR-R10)
  - idempotency: membership revoke uses the 128-offset encoding so reactivation restores prior state (SHR-R02)
- Contract `send_api` [http] bitwarden_clients -> sends (SND-R01, SND-R03, SND-R04, SND-R05, SND-R08)
  - idempotency: each access increments access_count; at max the send is permanently inaccessible (SND-R04)
- Contract `send_otp_email` [job] sends -> smtp_server (SND-R07)
  - idempotency: OTP codes are single-use per send access attempt; resends generate new codes
  - on_failure: SMTP failure leaves the send locked; the recipient can request a new code
- Contract `emergency_access_api` [http] bitwarden_clients -> emergency-access (EMA-R01, EMA-R02, EMA-R03, EMA-R06, EMA-R07)
  - idempotency: state transitions are guarded by the lifecycle enum; duplicate approve/reject calls are no-ops once terminal (EMA-R03)
- Contract `scheduled_jobs` [job] ['vault', 'sends', 'emergency-access'] -> vault -> sends -> emergency-access (VLT-R04, SND-R11, EMA-R05)
  - idempotency: purges and auto-approvals are date/status driven; rerunning a tick is safe (VLT-R04, SND-R11, EMA-R05)
  - on_failure: a failed tick retries on the next schedule; overdue items remain eligible
- Contract `emergency_access_email` [job] emergency-access -> smtp_server (EMA-R04, EMA-R09)
  - idempotency: notifications fire on recovery_initiated and auto-approval transitions only (EMA-R04, EMA-R09)
  - on_failure: email failure does not block the wait-time countdown; last_notification_at tracks attempts

---
Gate status: OK
