# Spec (generated; do not edit)

**Self-hosted cloud storage where users keep files, share them with people or public links, and collaborate over WebDAV and OCS APIs.**  (size L)

**Users:** user: Account holder with a personal files storage, quota and group memberships; admin: Server administrator managing users, groups, apps, external storage and global policies; share_recipient: User or group member who receives access to shared files and folders; anonymous: Unauthenticated visitor accessing public link shares and public pages; app: Installed application acting through capabilities, DAV endpoints and provisioning APIs

**Scope:** user accounts, groups, login throttling, second factors and provisioning API; personal files storage, filename policy, quota enforcement, external storage mounts; file shares of all types with permissions, expiration, passwords and reshares; file versions and trash bin with retention policies; application lifecycle including shipped apps and group-restricted enablement

**Out of scope:** CalDAV/CardDAV object semantics, Talk, Office, Photos and other bundled apps beyond lifecycle; LDAP and external user backend internals beyond backend abstraction; end-to-end encryption key management and server-side encryption details; full text search, activity feed and notification internals beyond their triggers; theming, white-labeling, white pages customization and deployment/ops concerns

## accounts (ACC) - User accounts, groups, login throttling, multi-factor and WebAuthn, per-user quota and account lifecycle.
- **User**: uid, display_name, quota, backend, enabled, created_at
- **Group**: gid, display_name, members, created_at
- **LoginThrottle**: ip, action, attempts, last_attempt
- States User: created -> active -> disabled | deleted
- States Group: created -> active -> deleted
- `ACC-R01` User ids are unique across all configured user backends and a user can only exist once regardless of which backend provides it.
- `ACC-R02` A user has a quota value of 'none' for unlimited space or a size string resolved against the server default quota and preset list when set to 'default'.
- `ACC-R03` Unlimited quota can be forbidden server-wide, in which case the default falls back to the first configured quota preset instead of 'none'.
- `ACC-R04` Login attempts are throttled per IP and action with an exponential delay starting at 200 ms doubling per failed attempt up to 30 seconds, and allow-listed IPs bypass throttling.
- `ACC-R05` Authentication supports password login plus pluggable second factors (two-factor apps, backup codes, WebAuthn) and remember-me sessions.
- `ACC-R06` Users belong to groups; a group can be shared to as a whole and group membership is resolved dynamically from the group manager.
- `ACC-R07` Deleting a user removes their files, revokes their shares, sessions and group memberships through dedicated cleanup listeners.
- `ACC-R08` Group deletion removes group shares and the group itself; users inside are not deleted.
- `ACC-R09` Disabled or deleted users are hidden from share recipient lookups and their existing shares are treated as nonexistent for recipients.
- `ACC-R10` User display names and avatars are cached per user and refreshed when profile data changes.
- `ACC-R11` Administrative provisioning APIs allow admins to create, update, enable, disable and delete users and manage group membership.
- `ACC-R12` User status (online, away, dnd, invisible) is tracked per user and can restrict interactions such as share creation.

**Stories:**
- `ACC-UC01` [P1] User logs in with password and optional second factor (ACC-R04, ACC-R05)
  - Given valid credentials, when login succeeds, then a session is established and an optional second factor is challenged when configured
  - Given repeated failed logins from one IP, when attempts accumulate, then each subsequent attempt is delayed up to the 30 s cap
  - Given an allow-listed IP, when login attempts occur, then no throttling delay applies
- `ACC-UC02` [P1] Admin provisions users and quotas (ACC-R01, ACC-R02, ACC-R03, ACC-R11)
  - Given a provisioning token, when an admin creates a user with a 5 GB quota, then the account exists with that quota
  - Given unlimited quota disabled, when a user quota is unset, then the default resolves to the first quota preset rather than 'none'
  - Given a duplicate uid from another backend, when creation is attempted, then it is rejected
- `ACC-UC03` [P1] User is deleted and everything is cleaned up (ACC-R07, ACC-R09)
  - Given a user with files and shares, when the admin deletes the account, then files, shares, sessions and group memberships are removed
  - Given a share owned by a disabled user, when a recipient lists shares, then the share is hidden as nonexistent
- `ACC-UC04` [P2] Admin manages groups (ACC-R06, ACC-R08)
  - Given a group with members, when the group is shared to, then every member resolves the share through group membership
  - Given a deleted group, when shares referencing it are resolved, then they are removed
- `ACC-UC05` [P3] User sets availability status (ACC-R12)
  - Given a user setting status to do-not-disturb, when interaction checks run, then restricted actions are blocked according to the status policy

## files (FIL) - Per-user file storage over WebDAV, filename policy, quota enforcement and external/shared storage mounts.
- **File**: path, owner, size, mimetype, mtime, etag
- **StorageMount**: path, storage, owner, permissions
- States File: uploading -> stored -> modified -> deleted | trashed
- States StorageMount: mounted -> unmounted -> broken
- `FIL-R01` Every user gets a personal files storage rooted at their files directory; files are addressed by normalized paths of files and folders.
- `FIL-R02` Filenames are validated against a forbidden set: control characters, configured invalid characters, reserved names, basenames and extensions such as .part and .filepart, all checked case-insensitively.
- `FIL-R03` A user's quota is enforced by a storage wrapper that rejects writes which would exceed the resolved quota, including optionally counting external storage usage.
- `FIL-R04` External storage backends can be mounted into a user's tree with per-mount permissions and credentials managed by the user or admin.
- `FIL-R05` Shared files and folders appear inside the recipient's tree as mounts exposing only the permissions granted by the share.
- `FIL-R06` File operations go through WebDAV (SabreDAV) supporting properties, locks and partial content; bulk uploads assemble chunked transfers server-side.
- `FIL-R07` Every stored node carries an etag that changes on content or metadata change and is used for sync conflict detection by clients.
- `FIL-R08` Uploads that exceed server limits are rejected; .part temporary files are internal and forbidden as final names.
- `FIL-R09` Deleting a file or folder moves it to the trash bin rather than erasing it immediately.
- `FIL-R10` Restoring from trash returns the node to its original path when possible or to a renamed fallback location on conflict.
- `FIL-R11` Storage failures surface as filesystem exceptions mapped to DAV error responses without partial state.

**Stories:**
- `FIL-UC01` [P1] User uploads and organizes files (FIL-R01, FIL-R02, FIL-R06, FIL-R08)
  - Given an authenticated user, when a file is PUT to a DAV path, then it is stored under their files root and an etag is assigned
  - Given a filename containing a forbidden character or reserved name, when the upload is attempted, then it is rejected by the filename validator
  - Given an upload larger than the server limit, when it is attempted, then it is rejected before storage
- `FIL-UC02` [P1] Quota blocks writes when full (FIL-R03, ACC-R02)
  - Given a user with a 1 GB quota and 900 MB used, when a 200 MB file is written, then the write fails with insufficient storage
  - Given a user with 'none' quota and unlimited allowed, when large files are written, then no quota check blocks them
- `FIL-UC03` [P1] User mounts external storage (FIL-R04, FIL-R05)
  - Given an admin-configured external storage, when the user authenticates it, then it appears as a mount in their files tree
  - Given a received share, when the recipient browses files, then the share appears as a read-only or read-write mount per its permissions
- `FIL-UC04` [P2] Client syncs using etags (FIL-R07)
  - Given a stored file, when its content changes, then its etag changes so sync clients detect the modification
  - Given an unchanged file, when properties are re-fetched, then the etag stays stable
- `FIL-UC05` [P2] User deletes and restores a file (FIL-R09, FIL-R10)
  - Given a stored file, when the user deletes it, then it moves to trash and disappears from the files tree
  - Given a trashed file, when restored and the original path is free, then it reappears at the original location

## shares (SHA) - Share creation, types, permissions, expiration, passwords, reshares and public links across the OCS share API.
- **Share**: id, share_type, node_id, shared_with, shared_by, share_owner, permissions, token, password_hash, expiration_date, target, parent
- States Share: pending -> active -> expired -> deleted | declined
- `SHA-R01` Share types cover user, group, link, email, remote user, remote group, circle and app-specific types; each type validates that its recipient field is set or empty as required.
- `SHA-R02` Permissions are a bitmask of read, update, create, delete and share (all = 31); values outside 0-31 are rejected.
- `SHA-R03` A user share cannot target the share owner and a user cannot share with themselves; the shared path must be an existing file or folder.
- `SHA-R04` Creating a user or group share for a path already shared identically throws an AlreadyShared error; a user already covered by a group share from another owner is also rejected.
- `SHA-R05` A folder containing received shares cannot be shared itself, enforcing a flat sharing model where the owner always sees direct shares.
- `SHA-R06` The share owner is the owner of the shared path, not necessarily the user who created the share; shares of federated storage resolve the owner from the parent mount.
- `SHA-R07` Link and email shares get a generated token (minimum 6, default 15, maximum 32 characters) and store only the hashed password; the plaintext is used at most for the notification mail.
- `SHA-R08` Share passwords are optional per policy, must satisfy the password policy event, and expired password timestamps invalidate the password.
- `SHA-R09` Expiration dates are validated per share class (internal, remote, link); enforced policies require a date and cap it at the configured maximum days, while defaults can auto-apply.
- `SHA-R10` Reshares require the share permission bit; a recipient can only reshare with permissions equal to or narrower than what they received.
- `SHA-R11` Accepting a share creates the recipient's mount; pending shares can be declined, and deleting from self removes only the recipient's view.
- `SHA-R12` Expired shares are lazily deleted on access and a background job expires shares in bulk.
- `SHA-R13` User or group deletion removes all shares where they are recipient or group target; disabled users' shares are hidden from recipients.
- `SHA-R14` Public link access requires the token, optional password and unexpired date; view-without-download can restrict recipients to preview only.
- `SHA-R15` Share recipient enumeration (sharee search) can be restricted by config to specific matching fields and groups.

**Stories:**
- `SHA-UC01` [P1] User shares a folder with another user (SHA-R01, SHA-R02, SHA-R03, SHA-R04, SHA-R06)
  - Given a folder owned by alice, when bob (with share permission) shares it to carol with read permission, then the share owner is alice and carol receives a read mount
  - Given the same folder already shared to carol, when a duplicate share is attempted, then it fails with AlreadyShared
  - Given a permissions value of 40, when share creation is attempted, then it is rejected
- `SHA-UC02` [P1] User creates a public link share (SHA-R07, SHA-R08, SHA-R09, SHA-R14)
  - Given link shares enabled, when a user creates a link share with a password and 7-day expiry, then a token is generated and only the password hash is stored
  - Given an expired share, when the public URL is opened, then the share is deleted lazily and access is denied
  - Given a password-protected share, when the wrong password is submitted, then access is denied and the stored hash is unchanged
- `SHA-UC03` [P1] Recipient accepts and manages a share (SHA-R10, SHA-R11, SHA-R05)
  - Given a pending share, when the recipient accepts, then the file appears in their tree under the configured share folder
  - Given a share without the share permission bit, when the recipient tries to reshare, then it is rejected
  - Given a folder containing received shares, when its owner tries to share it, then it is rejected
- `SHA-UC04` [P2] Admin enforces share expiration policy (SHA-R09, SHA-R15)
  - Given enforced expiration with a 30-day cap, when a share requests 60 days, then it is rejected
  - Given default expiration enabled, when a share omits a date, then the configured default is applied
  - Given enumeration limited to specific fields, when sharee search runs, then only matching fields are queried
- `SHA-UC05` [P2] Cleanup after user removal (SHA-R12, SHA-R13)
  - Given a user deleted from the system, when shares are resolved, then all shares they received or sent are removed
  - Given an expired share pending cleanup, when the expiration job runs, then it is deleted in bulk

## versions-trash (VER) - File versioning history with retention policies and the trash bin with restore and expiration.
- **Version**: file_id, revision, timestamp, size, mimetype, author
- **TrashItem**: file_id, original_location, deleted_at, deleted_by, size
- States Version: stored -> expired -> purged
- States TrashItem: trashed -> restored | expired -> purged
- `VER-R01` Content changes to supported files create a new version capturing the previous content, timestamp and author; the first version may be skipped for newly created files.
- `VER-R02` Versions can be listed, downloaded, restored over the current file and deleted individually or in bulk by the file owner.
- `VER-R03` Version retention is configured as 'min,max' days, 'auto' or 'disabled'; versions older than the max age always expire.
- `VER-R04` Versions older than the min age expire only when the user's quota is exceeded and purging to save space is allowed.
- `VER-R05` Quota pressure purges versions (and trash) starting with the oldest entries until enough space is reclaimed.
- `VER-R06` Trash bin entries keep the original path, deletion time and deleter; restore returns the file to its original location.
- `VER-R07` Trash retention defaults to an 'auto' policy equivalent to 30 days and follows the same min/max/auto/disabled semantics as versions.
- `VER-R08` Permanent deletion empties trash items immediately; bulk empty-trash is available to the user.
- `VER-R09` Trash entries count against the user's quota until purged, which is why quota pressure also expires trash.
- `VER-R10` Version and trash metadata are stored per user so listings are scoped to the owner's data only.

**Stories:**
- `VER-UC01` [P1] User edits a file and recovers an old version (VER-R01, VER-R02, VER-R03)
  - Given a stored file, when its content is modified, then a version with the previous content is created
  - Given several versions, when the user restores an older one, then the current file is replaced by that version's content
  - Given a version older than the max retention age, when expiration runs, then it is purged
- `VER-UC02` [P1] User deletes a file and restores it from trash (VER-R06, VER-R07)
  - Given a stored file, when deleted, then it appears in trash with its original location
  - Given a trashed file, when restored and the target path is free, then it returns to the original location
  - Given a trashed file older than the retention max, when expiration runs, then it is permanently purged
- `VER-UC03` [P2] Quota pressure purges oldest history first (VER-R04, VER-R05, VER-R09)
  - Given a user over quota, when cleanup runs, then versions older than min age and trash entries are purged oldest-first until space is reclaimed
  - Given versions younger than min age, when quota is exceeded, then they are kept while older ones go first

## apps (APP) - Application lifecycle: shipped apps, installation, per-instance and per-group enablement, capabilities and protected app types.
- **AppInfo**: id, name, version, types, shipped
- **AppState**: app_id, enabled, enabled_for_groups
- States AppState: installed -> enabled -> disabled -> uninstalled
- `APP-R01` Apps declare metadata (id, name, version, types) parsed from their info.xml; shipped apps are listed in core/shipped.json.
- `APP-R02` An app must be installed (have an installed_version) before it can be enabled; enabling a non-installed app is rejected.
- `APP-R03` Enabling sets the app's enabled flag globally, dispatches enable events and clears app caches so capabilities register.
- `APP-R04` Apps can be enabled for specific groups only; apps with protected types cannot be group-enabled.
- `APP-R05` Disabling an app unregisters its capabilities, routes, settings panels and listeners until re-enabled.
- `APP-R06` Shipped apps cannot be uninstalled, only disabled; uninstalling them is not offered.
- `APP-R07` Apps can declare protected types that restrict how they may be enabled or managed.
- `APP-R08` App upgrades run migrations and record installed_version; downgrades and missing requirements block the upgrade.
- `APP-R09` Enabled state can be forced past Nextcloud version requirements only with an explicit force flag recorded by the admin.
- `APP-R10` User-facing features (files UI, DAV endpoints, settings) exist only while their providing app is enabled.

**Stories:**
- `APP-UC01` [P1] Admin enables and disables apps (APP-R02, APP-R03, APP-R05)
  - Given an installed app, when the admin enables it, then its capabilities and routes become active
  - Given an enabled app, when it is disabled, then its endpoints and UI entries disappear until re-enabled
  - Given an app never installed, when enable is attempted, then it is rejected
- `APP-UC02` [P1] Admin restricts an app to groups (APP-R04, APP-R07)
  - Given a non-protected app, when enabled for the sales group, then only members of that group see its features
  - Given an app with a protected type, when group enablement is attempted, then it is rejected
- `APP-UC03` [P2] Shipped apps stay but can be disabled (APP-R01, APP-R06)
  - Given a shipped app listed in shipped.json, when uninstall is attempted, then it is not permitted; disabling is allowed
  - Given an installed third-party app, when uninstalled, then its files and config are removed

## Non-functional
- `NF01` Passwords and share passwords are stored only as hashes; plaintext passwords are never persisted and are exposed at most once for notification purposes.
- `NF02` Login attempts are throttled per IP and action with exponential delay capped at 30 seconds; allow-listed IPs bypass throttling.
- `NF03` Share tokens are random strings between 6 and 32 characters with a 15-character default, giving a large keyspace against guessing.
- `NF04` Filenames are validated server-side against forbidden characters, names, basenames and extensions before any storage write.
- `NF05` Every stored node exposes an etag that changes on content or metadata change, enabling client sync conflict detection.
- `NF06` Error responses follow the OCS/DAV conventions with numeric status codes and structured error payloads.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream nextcloud/server at commit 32cb16c1c7b951fea9ac59d6103044daf528d288 on branch master; coverage is partial for this monorepo.
- `A02` Quoted numbers are stock defaults (30-day trash retention, 15-char share tokens, 200 ms initial throttle delay, 30 s max delay); deployments can override them.
- `A03` Share types room and deck are delegated to their apps and are only enumerated, not specified here.

## Constraints
- **team**: na: upstream is a large community open-source project; the catalog entry documents existing behavior
- **deadline**: na: continuously released self-hosted platform with no delivery deadline
- **budget_monthly**: na: zero recurring license cost; infrastructure cost depends on the chosen deployment
- **infra_allowed**: ['PHP-FPM behind a web server (Apache or nginx)', 'MySQL/MariaDB, PostgreSQL or SQLite database', 'Redis for distributed locking, cache and transactional file locking', 'cron.php or AJAX-based background jobs', 'S3-compatible or other external storage backends mounted per user']
- **infra_forbidden**: ['kafka']

## Technical plan
- **language_runtime**: PHP on PHP-FPM behind Apache or nginx
- **datastore**: MySQL/MariaDB, PostgreSQL or SQLite through PDO
- **cache_locking**: Redis for cache, distributed locking and transactional file locking
- **api**: SabreDAV WebDAV for files plus OCS provisioning endpoints
- **background**: cron.php or AJAX-triggered maintenance jobs
- **apps**: shipped and group-enabled apps providing DAV endpoints and provisioning APIs
- `D01` PHP monolith where apps are plugins contributing DAV collections, OCS endpoints and provisioning APIs
  - because: upstream nextcloud/server is a single PHP codebase with an app framework; APP rules define the lifecycle this shape enables
  - rejected: a fixed set of hardcoded features without the app layer
  - accepted_loss: app boundaries add indirection to every feature area
  - revisit_when: core features stabilize enough to merge apps into core
- `D02` files addressed by normalized virtual paths over per-user storage roots
  - because: FIL-R01 to FIL-R03 require personal roots, quota enforcement and external storage mounts in one path model
  - rejected: opaque file ids without a hierarchical path namespace
  - accepted_loss: path normalization and filename policy must run on every operation
  - revisit_when: a storage backend cannot support the path model
- `D03` shares materialize as mounts inside the recipient tree exposing only granted permissions
  - because: FIL-R05 and SHA rules require unified access through the same file APIs
  - rejected: a separate share-access code path outside the file tree
  - accepted_loss: share state must stay consistent with the underlying file tree
  - revisit_when: mount-per-share overhead grows beyond acceptable request cost
- `D04` trash bin and versions as first-class file lifecycle instead of hard delete
  - because: FIL-R09, FIL-R10 and VER-R01 to VER-R04 specify retention-driven deletion and restoration
  - rejected: immediate physical deletion on user delete
  - accepted_loss: storage grows until retention jobs purge entries
  - revisit_when: retention guarantees can move to the storage backend

## Data model
- **User**: uid, display_name, quota, backend, enabled, created_at
- **Group**: gid, display_name, members, created_at
  - members -> User (many-to-many)
- **LoginThrottle**: ip, action, attempts, last_attempt
- **AppInfo**: id, name, version, types, shipped
- **AppState**: app_id, enabled, enabled_for_groups
  - app_id -> AppInfo (many-to-one)
- **File**: path, owner, size, mimetype, mtime, etag
  - owner -> User (many-to-one)
- **StorageMount**: path, storage, owner, permissions
  - owner -> User (many-to-one)
- **Share**: id, share_type, node_id, shared_with, shared_by, share_owner, permissions, token, password_hash, expiration_date, target, parent
  - node_id -> File (many-to-one)
  - shared_by -> User (many-to-one)
  - share_owner -> User (many-to-one)
- **Version**: file_id, revision, timestamp, size, mimetype, author
  - file_id -> File (many-to-one)
  - author -> User (many-to-one)
- **TrashItem**: file_id, original_location, deleted_at, deleted_by, size
  - file_id -> File (many-to-one)
  - deleted_by -> User (many-to-one)

## Contracts
- Contract `webdav_api` [http] webdav_client -> files (FIL-R01, FIL-R02, FIL-R03, FIL-R06, FIL-R07, FIL-R08)
  - idempotency: na: DAV methods carry their own semantics; etags per NF05 drive client sync conflict detection
- Contract `ocs_provisioning` [http] provisioning_client -> accounts -> apps (ACC-R01, ACC-R05, APP-R01, APP-R04)
  - idempotency: provisioning calls are standard create/update operations over user and app state
- Contract `share_access` [http] public_visitor -> shares -> files (SHA-R01, SHA-R02, SHA-R03, SHA-R04, FIL-R05)
  - idempotency: share access resolves through the same file APIs with share-granted permissions per FIL-R05
- Contract `retention_maintenance` [job] versions-trash -> files (FIL-R09, FIL-R10, VER-R01, VER-R03, VER-R04)
  - idempotency: retention rules expire versions by configured min/max days per VER-R03
  - on_failure: expired entries are purged by the next cron run; failures are retried on the next maintenance cycle
- Contract `external_storage` [http] files -> external_storage (FIL-R04, FIL-R03)
  - idempotency: na: external backends decide their own idempotency; broken mounts stay listed but error on access per FIL-R04

---
Gate status: OK
