# Spec (generated; do not edit)

**Self-hosted web file manager where admins create users with scoped directories, permission flags and path rules, and users browse, upload, share and manage files through a REST API.**  (size M)

**Users:** admin: Administrator who manages users, global settings, rules and commands; user: Authenticated user confined to their scope directory with a fixed permission flag set; share_visitor: Anonymous visitor accessing files through a public share link, optionally password-protected

**Scope:** user accounts with permission flags, per-user rules, commands allowlist and home scope; JSON, proxy, hook and no-auth authentication methods with JWT sessions; scoped filesystem operations - listing, upload (multipart and tus), download, delete, copy, rename, search, preview and raw access; share links with random hash, optional expiry and optional bcrypt password; global and per-user path allow/deny rules, hidden dotfiles and symlink confinement; admin settings for signup, branding, defaults, commands, tus and server options

**Out of scope:** the frontend SPA screens, themes and client-side UX behavior; storage backend implementation details (BoltDB internals, diskcache, redis upload cache); thumbnail image processing pipeline internals beyond the preview contract; OIDC/SSO provider configuration beyond the pluggable auth method interface; deployment packaging (Docker, compose) and CLI flag defaults documentation

## users (USR) - User accounts with permission flags, password policy, self-service updates, signup and JWT session tokens.
- **User**: id, username, password, scope, locale, viewMode, perm, commands, rules, sorting, lockPassword, hideDotfiles
- **Permissions**: admin, execute, create, rename, modify, delete, share, download
- **AuthToken**: userId, issuedAt, expiresAt
- `USR-R01` Username is required and unique; passwords are required, bcrypt hashed, must meet the configured minimum length (default 12) and must not be on the common password list.
- `USR-R02` User permissions are a fixed flag set of admin, execute, create, rename, modify, delete, share and download.
- `USR-R03` Only admins can list all users, create users, or modify the username, scope, lockPassword, perm, commands and rules fields of any user.
- `USR-R04` A non-admin can only read and update their own user record, and a full "all" field update is forbidden for non-admins.
- `USR-R05` Under JSON auth, changing sensitive fields (username, password, scope, lockPassword, commands, perm or all) requires submitting the current password.
- `USR-R06` A non-admin user with lockPassword enabled cannot change their own password.
- `USR-R07` The share permission cannot be granted without the download permission.
- `USR-R08` Under JSON auth, deleting a user account requires submitting the account's current password.
- `USR-R09` When signup is enabled, self-registration creates a user with default preferences but never admin or execute permissions and commands emptied.
- `USR-R10` Login issues a JWT HS256 token signed with the server key, accepted via the X-Auth header, with configurable expiration.
- `USR-R11` Responses carry X-Renew-Token when the token expires within one hour or the user record was modified after issuance; the renew endpoint issues a fresh token.
- `USR-R12` Each user's filesystem scope defaults under the configured user home base path and can be derived per user when createUserDir is enabled.

**Stories:**
- `USR-UC01` [P1] User logs in with username and password and receives a JWT (USR-R01, USR-R10, USR-R11)
  - Given valid credentials under JSON auth, when login is called, then a signed JWT is returned in the token field
  - Given an expired or soon-to-expire token, when any API call is made, then the response includes the X-Renew-Token header
  - Given a wrong password, when login is called, then authentication fails without issuing a token
- `USR-UC02` [P1] Admin creates a user with scoped permissions (USR-R02, USR-R03, USR-R07, USR-R12)
  - Given admin auth, when a user is created with a scope and permission flags, then the user is persisted with a bcrypt password hash
  - Given share permission without download, when the user is saved, then it is rejected
  - Given a non-admin token, when user creation is attempted, then it is forbidden
- `USR-UC03` [P1] User updates their own profile fields (USR-R04, USR-R05)
  - Given a valid token, when the user updates locale or viewMode, then the change is saved without the current password
  - Given a JSON-auth user changing their password, when no current password is submitted, then the request is rejected
  - Given a non-admin requesting an "all" update, when submitted, then it is forbidden
- `USR-UC04` [P2] Visitor signs up when self-registration is enabled (USR-R09)
  - Given signup enabled and a unique username with a valid password, when signup is posted, then a non-admin user with a derived home scope is created
  - Given an existing username, when signup is posted, then a 409 conflict is returned
  - Given signup disabled, when signup is posted, then the method is not allowed
- `USR-UC05` [P2] User deletes their own account (USR-R08)
  - Given JSON auth and the correct current password, when the user deletes their account, then the user record is removed
  - Given an incorrect current password, when deletion is attempted, then it is rejected

## filesystem (FS) - Scoped file operations over the REST API - listing, metadata, upload (multipart and tus), download, delete, copy, rename, search, preview, raw and checksum.
- **FileInfo**: name, path, size, modified, isDir, type, content, executable, owner
- **Upload**: path, offset, size
- `FS-R01` Every file operation is confined to the requesting user's scope directory; paths are cleaned and the root path cannot be deleted or used as a copy destination.
- `FS-R02` Resource GET returns file metadata; directories return their entries sorted by the user's saved sorting preference.
- `FS-R03` File content download requires the download permission; without it the API returns 202 Accepted without content.
- `FS-R04` Upload requires the create permission and a path allowed by rules; when the destination exists, override requires the modify permission, rename generates a version-suffixed name, and neither yields 409 Conflict.
- `FS-R05` Resumable uploads are supported through the tus protocol endpoints for create, head, patch and delete.
- `FS-R06` Deletion requires the delete permission, is forbidden for the scope root, removes share links under the path for the user and deletes cached thumbnails.
- `FS-R07` Copy requires the create permission, rename requires the rename permission, and overriding an existing destination additionally requires the modify permission.
- `FS-R08` Copy, rename and delete re-evaluate path rules on every descendant so a denied child cannot be bypassed through an allowed parent.
- `FS-R09` Recursive listing returns a flat array of every entry under a directory in a single call and aborts early when the client disconnects.
- `FS-R10` The checksum query parameter computes the file hash only when the user holds the download permission.
- `FS-R11` Command execution requires server exec enabled, the user's execute permission and the command name present in the user's allowlist; commands run over websocket.
- `FS-R12` The preview endpoint serves resized images or generated thumbnails when enabled, and the raw endpoint serves file bytes or archives.

**Stories:**
- `FS-UC01` [P1] User browses and downloads files inside their scope (FS-R01, FS-R02, FS-R03)
  - Given a valid token, when the user requests a directory, then its entries are returned sorted by their preference
  - Given a file and the download permission, when raw is requested, then the file bytes are served
  - Given a user without download permission, when file content is requested, then a 202 response is returned without content
- `FS-UC02` [P1] User uploads files including resumable tus uploads (FS-R04, FS-R05)
  - Given create permission and an allowed path, when files are posted, then they are written to the destination
  - Given an existing destination without override or rename, when uploading, then a 409 conflict is returned
  - Given a tus upload in progress, when patch requests arrive, then the upload offset advances until completion
- `FS-UC03` [P1] User copies, renames and deletes files respecting permissions and rules (FS-R06, FS-R07, FS-R08)
  - Given rename permission, when a rename is requested, then the file is moved and thumbnails are invalidated
  - Given create permission, when a copy is requested to an allowed destination, then the tree is duplicated
  - Given a subtree containing a rule-denied descendant, when delete or move targets the parent, then the operation is rejected
- `FS-UC04` [P2] User searches and lists a directory recursively (FS-R09, FS-R12)
  - Given a large directory tree, when recursive listing is requested, then all entries are returned in one flat list
  - Given an image file, when the preview endpoint is called with a size, then a resized preview is served

## sharing (SHR) - Public share links with random hashes, optional expiry and optional bcrypt password, served by unauthenticated endpoints that rebase onto the shared path.
- **ShareLink**: hash, path, userID, expire, passwordHash, token
- States ShareLink: active -> expired | deleted
- `SHR-R01` Creating a share requires both share and download permissions, and the target path must currently exist inside the user's scope.
- `SHR-R02` Each share link gets a random URL-safe hash; optional expiry is computed from a numeric value with units of seconds, minutes, days or hours.
- `SHR-R03` An optional share password is stored only as a bcrypt hash; API responses expose hasPassword and never the hash or the bypass token.
- `SHR-R04` Password-protected shares accept either the random URL token compared in constant time or the X-SHARE-PASSWORD header verified against the bcrypt hash.
- `SHR-R05` Public share and download endpoints perform no login but re-verify link validity, owner share and download permissions and expiry on every request.
- `SHR-R06` Public access rebases the filesystem onto the shared path while rule checks still resolve against the owner's original scope.
- `SHR-R07` Users list and delete only their own shares; admins can list all shares and delete any share.
- `SHR-R08` Deleting a file or directory removes the user's share links under that path prefix.
- `SHR-R09` Expired share links are lazily deleted from storage when listed or fetched, so they stop working immediately.

**Stories:**
- `SHR-UC01` [P1] User creates a share link for a file or folder (SHR-R01, SHR-R02, SHR-R03)
  - Given share and download permissions, when a share is posted for an existing path, then a link with hash and optional expiry is returned
  - Given a path that does not exist, when share is posted, then it is rejected
  - Given a password, when the share is created, then only hasPassword is exposed in the response
- `SHR-UC02` [P1] Anonymous visitor opens a public share (SHR-R04, SHR-R05, SHR-R06)
  - Given an unprotected share hash, when the public share endpoint is called, then the shared file or listing is returned
  - Given a password-protected share, when the correct password header or token is supplied, then access is granted
  - Given a wrong password, when access is attempted, then 401 is returned
  - Given an expired link, when access is attempted, then the link is treated as gone
- `SHR-UC03` [P2] User manages their share links (SHR-R07, SHR-R08)
  - Given a user token, when shares are listed, then only that user's links are returned while admins see all
  - Given ownership of the link, when delete is called, then the share is removed
  - Given a file deletion, when shares exist under its path, then they are removed with it

## rules (RUL) - Ordered allow/deny path rules from global settings and per-user lists, hidden dotfile handling and scoped filesystem symlink confinement.
- **Rule**: regex, allow, path, regexp
- `RUL-R01` A path is authorized by the last matching rule evaluated across global settings rules first and then per-user rules; with no match the default is allow.
- `RUL-R02` A non-regex rule matches the exact path, the path as a directory prefix or any descendant; regex rules match the path against the configured pattern.
- `RUL-R03` Non-regex rules are matched case-insensitively on case-insensitive filesystems, while regex rules are never case-folded.
- `RUL-R04` When hideDotfiles is enabled for the user, paths whose basename starts with a dot are hidden from listings and denied for operations.
- `RUL-R05` A user's filesystem is rooted at their scope directory so absolute path escapes are rejected for every operation.
- `RUL-R06` Unless followExternalSymlinks is enabled, any symlink whose target resolves outside the scope is refused, including writes validated through the nearest existing ancestor.
- `RUL-R07` Non-admin users cannot modify their own rules field; rules are admin-managed per user.

**Stories:**
- `RUL-UC01` [P1] Admin restricts a user to an allowed subtree (RUL-R01, RUL-R02)
  - Given a deny rule for a path, when the user accesses it or a descendant, then access is forbidden
  - Given a later allow rule matching the same path, when evaluated, then the last matching rule wins
  - Given a path outside all rules, when accessed, then it is allowed by default
- `RUL-UC02` [P1] User is blocked from escaping scope via symlink (RUL-R05, RUL-R06)
  - Given a symlink inside the scope pointing outside it, when the user reads or writes through it, then the operation is refused
  - Given followExternalSymlinks enabled, when the same symlink is used, then the target is followed
  - Given a new file path under an existing in-scope directory, when created, then it is allowed
- `RUL-UC03` [P2] User with hideDotfiles cannot see hidden files (RUL-R04)
  - Given hideDotfiles enabled, when a directory containing .env is listed, then the entry is hidden
  - Given a direct request for the dotfile path, when operated on, then it is denied

## administration (ADM) - Admin-only settings management, pluggable auth methods, command execution configuration, signup control and server options.
- **Setting**: signup, hideLoginButton, createUserDir, userHomeBasePath, defaults, authMethod, rules, branding, tus, commands, shell, minimumPasswordLength, fileMode, dirMode, hideDotfiles
- **ServerOption**: root, port, address, tlsKey, tlsCert, baseURL, socket, log, enableThumbnails, enableExec, followExternalSymlinks, tokenExpirationTime
- `ADM-R01` Application settings are readable and writable only by admin users through the settings endpoints.
- `ADM-R02` The auth method is one of json, proxy, hook or noauth; json authenticates username and password, proxy trusts a configured identity header, hook delegates to an external command and noauth disables authentication.
- `ADM-R03` Command execution requires the server exec flag enabled, the user's execute permission and the command name present in the user's allowlist drawn from the global commands map.
- `ADM-R04` Signup, when enabled, is the only unauthenticated user creation path and always produces non-admin users.
- `ADM-R05` Server options cover root directory, bind address and port, TLS, base URL, log file, thumbnails, exec, symlink following and JWT token expiration.
- `ADM-R06` New users receive the configured default preferences including locale, view mode, sorting and permission defaults.
- `ADM-R07` The health endpoint returns status without authentication.

**Stories:**
- `ADM-UC01` [P1] Admin updates global settings (ADM-R01, ADM-R05)
  - Given an admin token, when settings are put, then signup, rules, branding, tus, commands and defaults are persisted
  - Given a non-admin token, when settings are read or written, then access is forbidden
- `ADM-UC02` [P1] Admin configures authentication method and signup (ADM-R02, ADM-R04)
  - Given authMethod json, when a user logs in, then username and password are verified against the stored bcrypt hash
  - Given authMethod proxy, when a request carries the configured identity header, then the matching user is authenticated
  - Given signup enabled, when an anonymous visitor signs up, then a restricted user account is created
- `ADM-UC03` [P2] Admin enables command execution for selected users (ADM-R03, ADM-R06)
  - Given exec enabled globally and a user with execute permission and an allowlisted command, when the command runs over websocket, then it executes with the configured argv
  - Given a command not in the user's allowlist, when invoked, then it is rejected as not allowed

## Non-functional
- `NF01` Filebrowser runs as a single Go binary serving a REST API and static frontend, persisting users, settings and shares in BoltDB by default.
- `NF02` All file access is confined to the user's scope directory through a scoped filesystem that also blocks escaping symlinks unless explicitly allowed.
- `NF03` Sensitive values are protected: passwords and share passwords are bcrypt hashed, share API responses never expose hashes or bypass tokens, and JWTs are HS256 signed with a server-generated 512-bit key.
- `NF04` Path authorization evaluates ordered allow/deny rules per request, including every descendant of recursive operations, rather than only the operation root.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream filebrowser/filebrowser at commit 833d908884d5c801f30f5c098d7977177eb3a36b on the master branch.
- `A02` Coverage targets the HTTP API and backend behavior; the Vue frontend and its states are out of scope.
- `A03` Auth hook and proxy auth delegate identity to external systems; their internals are treated as pluggable interfaces.

## Constraints
- **team**: na: upstream open-source community project; no fixed delivery team
- **deadline**: na: continuous upstream development on master
- **budget_monthly**: na: self-hosted single-binary deployment with no required services
- **infra_allowed**: ['single Go binary', 'embedded BoltDB', 'local filesystem', 'optional Redis/diskcache upload cache']
- **infra_forbidden**: ['kubernetes', 'kafka']

## Technical plan
- **backend**: Go single binary: HTTP REST API, scoped filesystem layer, pluggable auth methods
- **frontend**: Vue.js SPA served as static assets by the same binary
- **database**: BoltDB embedded KV store for users, settings and shares; optional diskcache/redis upload cache
- **auth**: JSON password, proxy identity header, external hook command or noauth; JWT HS256 sessions via X-Auth header
- **storage**: Local filesystem rooted at configured root with per-user scope directories
- **protocols**: REST JSON, multipart and tus resumable uploads, websocket command execution
- `D01` Single Go binary with embedded BoltDB and zero required external services
  - because: Self-hosted file manager must run with only a filesystem; matches constraints.infra_allowed
  - rejected: Client-server database and multi-service deployment
  - accepted_loss: Single node only; no horizontal scale-out or HA
  - revisit_when: Multi-node or HA deployment is required
- `D02` Stateless JWT HS256 sessions carried in the X-Auth header
  - because: API and SPA share one token transport with configurable expiration and renewal (USR-R10, USR-R11)
  - rejected: Server-side session store
  - accepted_loss: Revocation relies on expiry, security stamp or record modification
  - revisit_when: Compliance requires instant session revocation
- `D03` Ordered path allow/deny rules re-evaluated per request including every descendant
  - because: Scoped directories and share links must not be escapable through allowed parents (RUL-R01, FS-R08)
  - rejected: OS-level ACLs checked once at mount time
  - accepted_loss: Regex rules add per-request evaluation cost
  - revisit_when: Profiling shows rule evaluation on the hot path
- `D04` Pluggable auth methods: json, proxy, hook command and noauth
  - because: Deployments differ: reverse-proxy SSO, external identity commands or open LAN (ADM-R02)
  - rejected: Single built-in auth backend
  - accepted_loss: Hook auth delegates credential decisions to an external command
  - revisit_when: A standardized OIDC flow is demanded

## Data model
- **Setting**: signup: text, hideLoginButton: bool, createUserDir: text, userHomeBasePath: text, defaults: text, authMethod: text, rules: text, branding: text, tus: text, commands: text, shell: text, minimumPasswordLength: text, fileMode: text, dirMode: text, hideDotfiles: bool
- **ServerOption**: root: text, port: int, address: text, tlsKey: text, tlsCert: text, baseURL: text, socket: text, log: text, enableThumbnails: bool, enableExec: bool, followExternalSymlinks: text, tokenExpirationTime: decimal
- **FileInfo**: name: text, path: text, size: decimal, modified: text, isDir: text, type: text, content: text, executable: text, owner: text
- **Upload**: path: text, offset: int, size: decimal
- **Rule**: regex: text, allow: bool, path: text, regexp: text
- **ShareLink**: hash: bool, path: text, userID: int, expire: timestamp, passwordHash: text, token: text
  - userID -> User (many-to-one)
- **User**: id: int, username: text, password: text, scope: text, locale: text, viewMode: text, perm: text, commands: text, rules: text, sorting: text, lockPassword: text, hideDotfiles: bool
- **Permissions**: admin: bool, execute: bool, create: bool, rename: bool, modify: bool, delete: bool, share: bool, download: bool
- **AuthToken**: userId: int, issuedAt: text, expiresAt: text
  - userId -> User (many-to-one)

## Contracts
- Contract `rest_api` [http] API client -> users -> filesystem -> sharing -> rules -> administration (F, S, -, R, 0, 1, ,,  , F, S, -, R, 0, 4, ,,  , U, S, R, -, R, 1, 0, ,,  , R, U, L, -, R, 0, 1)
  - idempotency: Reads safe; uploads honor create/modify permissions with 409 on conflicts; deletes are permission-gated
- Contract `tus_uploads` [http] tus client -> filesystem (F, S, -, R, 0, 5)
  - idempotency: Resumable upload offsets make retried PATCH requests safe to repeat
- Contract `share_access` [http] Share visitor -> sharing -> filesystem (S, H, R, -, R, 0, 5, ,,  , S, H, R, -, R, 0, 6, ,,  , S, H, R, -, R, 0, 9)
  - idempotency: Every public request re-verifies link validity, expiry and owner permissions; expired links are lazily deleted
- Contract `websocket_commands` [http] Admin client -> administration -> filesystem (F, S, -, R, 1, 1, ,,  , A, D, M, -, R, 0, 3)
  - idempotency: Command runs require exec enabled, execute permission and allowlist entry; output streams over websocket
- Contract `auth_hook` [http] External auth system -> users -> administration (A, D, M, -, R, 0, 2)
  - idempotency: Hook auth delegates identity to an external command; result maps to a user or denial

---
Gate status: OK
