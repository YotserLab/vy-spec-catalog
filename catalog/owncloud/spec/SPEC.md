# Spec (generated; do not edit)

**Self-hosted file sync and sharing server where users store files in a personal tree, share them with people or the public, and federate shares across servers.**  (size L)

**Users:** user: Authenticated account holder who stores, uploads and shares files; admin: Server administrator who manages users, groups, storage mounts and global settings; subadmin: Group administrator who manages members of assigned groups only; anonymous: Public link visitor who accesses shared files without an account

**Scope:** user accounts, groups, administrator and sub-admin rights, per-user storage quota; personal file tree with upload/download/move/copy and quota enforcement; Share20 sharing model with bitmask permissions, user/group/link/guest/remote share types and pending/accepted/rejected states; per-user trash bin with configurable retention and restore; automatic file versioning with configurable retention and restore; federated sharing between servers via cloud IDs, remote shares, trusted servers and OCM notifications; external storage mounts (SMB, SFTP, WebDAV, local, Google) into the file tree

**Out of scope:** desktop and mobile sync client protocol internals beyond WebDAV endpoints; end-to-end encryption key management and file content encryption; talk/chat, calendar and contacts applications bundled with the server; full OCS/ provisioning REST API surface and app management endpoints; theming, translations and accessibility details of the web UI; high-availability clustering, object storage backends detail and monitoring stack

## accounts (AC) - User accounts, group membership, administrator and sub-admin rights, and per-user storage quota.
- **UserAccount**: uid, display_name, email, enabled, quota
- **Group**: gid, display_name, members
- States UserAccount: active -> disabled
- `AC-R01` Each account is identified by a unique user ID and authenticates with a password, an app-password token or another issued login token.
- `AC-R02` A disabled account cannot authenticate until an administrator re-enables it.
- `AC-R03` Users belong to groups; an administrator sees and manages all users and groups of the server.
- `AC-R04` A group admin (subadmin) may manage only members of its assigned groups, and only when the subadmin feature is enabled.
- `AC-R05` Creating a subadmin is rejected when the server administrator has disabled the subadmin feature.
- `AC-R06` A user quota accepts the value 'default', the value 'none' for unlimited storage, or a human-readable size that is converted to bytes.
- `AC-R07` A quota set to 'default' resolves to the server-wide default storage quota configured by the administrator.
- `AC-R08` Quota values are normalized and stored per user, overriding the account-level default.
- `AC-R09` Deleting a user removes the account while keeping or deleting its files according to the configured cleanup policy.

**Stories:**
- `AC-UC01` [P1] User logs in with username and password to access files (AC-R01, AC-R02)
  - Given an enabled account, when the user logs in with correct credentials, then a session is created
  - Given a disabled account, when the user tries to log in, then authentication is rejected
- `AC-UC02` [P2] Admin assigns a storage quota to a user (AC-R06, AC-R07)
  - Given a user with 'default' quota, when admin sets '5 GB', then the quota is stored as bytes
  - Given a user, when admin sets quota 'none', then storage usage is unlimited
- `AC-UC03` [P3] Admin appoints a subadmin for a group (AC-R04, AC-R05)
  - Given the subadmin feature is enabled, when admin appoints a subadmin for group G, then that user can manage members of G only

## files (FI) - Virtual filesystem tree of files and folders per user, with upload, download, move/copy and quota enforcement across WebDAV and web endpoints.
- **FileNode**: path, mime_type, size, mtime, owner_id
- **FolderNode**: path, owner_id, children
- **QuotaUsage**: owner_id, used_bytes, quota_bytes
- `FI-R01` Each user has a private file tree rooted at their home storage; files are addressed by absolute path.
- `FI-R02` Uploading creates or overwrites a file at the target path; writing beyond the remaining quota is rejected.
- `FI-R03` Copying or moving a file keeps it inside the same storage unless the destination is a mounted share.
- `FI-R04` Download streams file content; partial-content requests are supported for resumable transfers.
- `FI-R05` Used space counts stored bytes against the user's quota; 'none' quota never blocks writes.
- `FI-R06` External storage can be mounted into the tree as additional roots or folders.
- `FI-R07` File operations require the owning user or a share granting the matching permission bit.

**Stories:**
- `FI-UC01` [P1] User uploads and downloads a file (FI-R01, FI-R02, FI-R04)
  - Given an authenticated user, when uploading a file to /docs/report.pdf, then the file is stored and listed
  - Given a stored file, when the user downloads it, then the original bytes are returned
- `FI-UC02` [P1] User hits quota limit on upload (FI-R02, FI-R05)
  - Given 9.5 GB used of a 10 GB quota, when uploading a 1 GB file, then the write is rejected
- `FI-UC03` [P2] User organizes files with folders and moves (FI-R03)
  - Given file /a.txt, when moved to /docs/a.txt, then it is no longer at the old path

## sharing (SH) - Share20 model that lets users share files or folders with users, groups, links, guests and remote servers under a bitmask permission model.
- **Share**: share_id, share_type, share_with, node_path, permissions, state, token, password_hash, expiration
- States Share: pending -> accepted -> rejected
- `SH-R01` A share targets a file or folder and grants a bitmask of permissions: read(1), update(2), create(4), delete(8), share(16).
- `SH-R02` Share types are user(0), group(1), link(3), guest(4), remote(6) and remote-group(7); link shares expose a token instead of a recipient.
- `SH-R03` A new user/group share starts in pending state and becomes accepted when the recipient accepts it.
- `SH-R04` The share permission bit must be granted for the matching file operation; 'share' permission is required to re-share.
- `SH-R05` A public link share gets a random token and may carry a password hash and an expiration date.
- `SH-R06` Removing the 'share' permission from a recipient removes their ability to create further shares of that item.
- `SH-R07` Link share permission sets are normalized: creating a share defaults to read-only unless create/update/delete bits are requested.
- `SH-R08` Resharing a share the user received requires the share bit on the parent share.
- `SH-R09` Deleting or unsharing removes the share entry and revokes recipient access immediately.

**Stories:**
- `SH-UC01` [P1] User shares a folder with another user with read permission (SH-R01, SH-R02, SH-R03)
  - Given a folder owned by user A, when A shares it with user B with read permission, then B sees it after accepting
- `SH-UC02` [P1] User creates a password-protected public link (SH-R02, SH-R05, SH-R07)
  - Given a file, when the owner creates a link share with password and expiration, then anonymous access requires the password until expiry
- `SH-UC03` [P2] Recipient re-shares a received share (SH-R04, SH-R08)
  - Given a share with the share bit, when the recipient shares it onward, then the new share is created
  - Given a share without the share bit, when the recipient tries to re-share, then it is denied

## trashbin (TB) - Per-user trash bin that keeps deleted files and folders for a configurable retention period before permanent removal.
- **TrashItem**: original_path, deleted_time, size, owner_id, restore_path
- States TrashItem: active -> restored | expired
- `TB-R01` Deleting a file or folder moves it to the owner's trash bin instead of erasing it immediately.
- `TB-R02` The trash bin can be browsed, restored to the original path or to a chosen path, and emptied per user.
- `TB-R03` Deleted items keep their original path so restore can target it unless a name collision requires renaming.
- `TB-R04` Restoring an item recreates it at the target path and removes it from the trash.
- `TB-R05` Retention obligation is configurable: 'auto' keeps items for the default period while allowing early purge under space pressure.
- `TB-R06` Retention 'disabled' keeps items indefinitely; a numeric value keeps items for that many days.
- `TB-R07` Background expiration removes items older than the retention obligation.
- `TB-R08` Emptying the trash permanently deletes all items and frees the quota they occupied.

**Stories:**
- `TB-UC01` [P1] User deletes a file and restores it from trash (TB-R01, TB-R02, TB-R04)
  - Given file /docs/a.txt, when the user deletes it, then it appears in the trash bin
  - Given the file in trash, when the user restores it, then it reappears at /docs/a.txt
- `TB-UC02` [P2] Old trash items expire automatically (TB-R05, TB-R07)
  - Given retention of 30 days, when an item is 31 days old, then the expiration job deletes it permanently

## versions (VE) - Automatic file versioning that snapshots file content on change and allows listing, previewing, restoring and rolling back to previous versions.
- **FileVersion**: file_path, version_id, size, timestamp, owner_id
- States FileVersion: active -> expired
- `VE-R01` Saving a change to a file creates a new version snapshot of the previous content.
- `VE-R02` Versions are listed per file ordered by timestamp and can be downloaded or previewed individually.
- `VE-R03` Restoring a version copies its content back as the current file and itself creates a new version.
- `VE-R04` Versions are kept according to a configurable retention obligation with 'auto', 'disabled' or numeric days modes.
- `VE-R05` Under 'auto' retention, newer versions are kept longer and the oldest are pruned first when limits apply.
- `VE-R06` Deleting a file keeps its versions until the file is permanently removed or expires.
- `VE-R07` Versions consume the owner's quota like regular file content.

**Stories:**
- `VE-UC01` [P1] User restores an earlier version of a file (VE-R02, VE-R03)
  - Given a file with 3 versions, when the user restores version 2, then the current content becomes version 2 and a new version is created
- `VE-UC02` [P2] Old versions expire automatically (VE-R04, VE-R05)
  - Given auto retention, when the oldest versions exceed the limit, then they are pruned first

## federation (FE) - Federated sharing between ownCloud servers via cloud IDs, remote shares, trusted servers and Open Cloud Mesh notifications.
- **RemoteShare**: share_id, remote_server, remote_cloud_id, node_path, permissions, state
- **TrustedServer**: server_url, shared_secret
- **CloudId**: uid, server_host
- States RemoteShare: pending -> accepted -> rejected
- `FE-R01` Each user has a cloud ID composed of user ID and server host that other servers use to address shares.
- `FE-R02` Creating a remote share sends a notification to the recipient's server containing the share token and permissions.
- `FE-R03` An incoming federated share appears as pending until the local recipient accepts or rejects it.
- `FE-R04` Remote users and remote groups appear in share dialogs resolved through the server's address lookup.
- `FE-R05` Server-to-server calls authenticate with a shared secret configured in trusted servers.
- `FE-R06` The admin can allow or disallow incoming federated shares and outgoing shares globally.
- `FE-R07` Federated address books let users resolve cloud IDs of contacts from trusted servers.
- `FE-R08` A remote share mounts the remote file through a DAV proxy so reads and writes traverse both servers.

**Stories:**
- `FE-UC01` [P1] User shares a folder with a user on another server (FE-R01, FE-R02, FE-R03)
  - Given user A on server 1 and user B on server 2, when A shares to B's cloud ID, then B gets a pending share to accept
- `FE-UC02` [P2] Admin trusts a remote server (FE-R05)
  - Given server 2 is added as trusted with a shared secret, when server 1 calls it, then requests authenticate

## external-storage (EX) - External storage backends (SMB/CIFS, SFTP, WebDAV/ownCloud, local, S3-like, Google) mounted into the user's file tree with configurable auth and visibility.
- **ExternalStorage**: mount_point, backend, auth_type, credentials_ref, owner_scope
- **StorageAuth**: auth_type, credentials
- `EX-R01` External storage can be mounted at a folder path in a user's file tree as a personal, group or global mount.
- `EX-R02` Supported backends include SMB/CIFS, SFTP with key or password, WebDAV and ownCloud remote, local disk and Google Drive.
- `EX-R03` Authentication supports none, username/password, public key, OAuth and application credentials per backend.
- `EX-R04` Credentials are stored server-side and never exposed to the mounting user.
- `EX-R05` Mount configuration may be read-only or read-write depending on backend capability and settings.
- `EX-R06` Admin-defined mounts apply to all users or selected groups; personal mounts apply only to their owner.
- `EX-R07` Files on external storage support the same file operations as local files within backend limits.
- `EX-R08` Whether external storage counts toward the user's quota is configurable.

**Stories:**
- `EX-UC01` [P1] Admin mounts a company SMB share for a group (EX-R02, EX-R03, EX-R06)
  - Given an SMB backend with credentials, when admin mounts it for group G at /Shared, then members of G see it in their files
- `EX-UC02` [P2] User mounts personal WebDAV storage (EX-R01, EX-R03)
  - Given a personal mount definition, when the user opens their files, then the remote files appear under the mount point

## Non-functional
- `NF01` A user's quota in bytes is enforced on every write; uploads that exceed remaining space are rejected.
- `NF02` Trash and version retention obligations default to 'auto' which keeps items for a bounded period while allowing purge under space pressure.
- `NF03` Public link tokens are random strings of fixed length (15 characters) stored hashed where applicable.
- `NF04` Remote share notifications carry a shared-secret-authenticated server-to-server call.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream owncloud/core at commit 56c26a8c0fc11c0dc218535f2b3fa2a274ed409d on branch master.
- `A02` Coverage is partial and targets accounts, files, sharing, trashbin, versions, federation and external storage core domains.
- `A03` Password policy strength rules live in optional apps not verified here; authentication is described generically.

## Constraints
- **team**: na: upstream open-source project maintained by a community, no fixed team
- **deadline**: na: no release deadline; upstream ships versioned releases on its own cadence
- **budget_monthly**: na: self-hosted single-server deployment; infra cost is borne by the operator
- **infra_allowed**: ['PHP >= 8.3 on Apache or Nginx', 'MySQL/MariaDB, PostgreSQL or SQLite via PDO', 'APCu, Redis or Memcached cache', 'SabreDAV WebDAV file API', 'cron.php / occ background jobs', 'SMB/CIFS, SFTP, WebDAV, local and Google external storage backends']
- **infra_forbidden**: ['Kubernetes orchestration', 'Kafka event streaming', 'microservices decomposition', 'service mesh']

## Technical plan
- **runtime**: PHP >= 8.3 application on Apache or Nginx
- **framework**: ownCloud core PHP app (OCP/OC namespaces, Symfony components)
- **database**: MySQL/MariaDB, PostgreSQL or SQLite via PDO
- **cache**: APCu local cache with Redis or Memcached distributed cache
- **files_api**: SabreDAV WebDAV endpoint for file operations
- **background_jobs**: cron.php and occ background job runner
- **frontend**: server-rendered PHP pages plus JavaScript apps
- `D01` Serve files through a SabreDAV WebDAV endpoint as the primary file API
  - because: WebDAV gives PUT/GET/MKCOL/move semantics that sync clients already speak and constraints.infra_allowed lists no proprietary protocol
  - rejected: a custom REST-only file API without DAV semantics
  - accepted_loss: DAV quirks and partial-content handling must be implemented for every client
  - revisit_when: upstream adopts a new primary client protocol
- `D02` Keep file metadata in SQL and file bytes on pluggable storage backends
  - because: NF01 quota enforcement and path addressing need transactional metadata; pluggable storage unifies local, SMB, SFTP and remote mounts (constraints.infra_allowed)
  - rejected: object-storage-only layout without a metadata database
  - accepted_loss: metadata store and storage backend must stay consistent on move and delete
  - revisit_when: upstream makes object storage the primary backend
- `D03` Federate shares via cloud IDs and shared-secret-authenticated server-to-server notifications
  - because: NF04 requires authenticated server calls; cloud IDs (user@host) give a stable cross-server address without a central directory (constraints.infra_allowed)
  - rejected: a central federation directory or unsigned notifications
  - accepted_loss: each peer server must be configured as trusted manually
  - revisit_when: OCM provider discovery becomes mandatory upstream

## Data model
- **UserAccount**: uid, display_name, email, enabled, quota
- **Group**: gid, display_name, members
  - members -> UserAccount (many-to-many)
- **ExternalStorage**: mount_point, backend, auth_type, credentials_ref, owner_scope
  - credentials_ref -> StorageAuth (one-to-one)
- **StorageAuth**: auth_type, credentials
- **RemoteShare**: share_id, remote_server, remote_cloud_id, node_path, permissions, state
  - remote_server -> TrustedServer (many-to-one)
  - share_id -> Share (one-to-one)
- **TrustedServer**: server_url, shared_secret
- **CloudId**: uid, server_host
  - uid -> UserAccount (many-to-one)
- **FileNode**: path, mime_type, size, mtime, owner_id
  - owner_id -> UserAccount (many-to-one)
- **FolderNode**: path, owner_id, children
  - owner_id -> UserAccount (many-to-one)
- **QuotaUsage**: owner_id, used_bytes, quota_bytes
  - owner_id -> UserAccount (one-to-one)
- **Share**: share_id, share_type, share_with, node_path, permissions, state, token, password_hash, expiration
  - node_path -> FileNode (many-to-one)
- **TrashItem**: original_path, deleted_time, size, owner_id, restore_path
  - owner_id -> UserAccount (many-to-one)
- **FileVersion**: file_path, version_id, size, timestamp, owner_id
  - owner_id -> UserAccount (many-to-one)
  - file_path -> FileNode (many-to-one)

## Contracts
- Contract `dav-file-api` [http] files -> WebDAV clients (FI-R01, FI-R02, FI-R03, FI-R04, FI-R07)
  - idempotency: PUT overwrites the target path; DELETE removes the node; repeated requests converge
- Contract `federated-share-notification` [http] federation -> federated ownCloud/Nextcloud servers (FE-R02, FE-R03, FE-R05, FE-R08)
  - idempotency: each remote share carries a unique token; the recipient dedupes by share id
- Contract `retention-and-quota-jobs` [job] trashbin -> files (TB-R05, TB-R07, TB-R08, VE-R04, VE-R05, FI-R05)
  - idempotency: purge is driven by the retention deadline; re-running deletes only expired items
  - on_failure: a failed purge retries on the next cron run; items stay until deleted

---
Gate status: OK
