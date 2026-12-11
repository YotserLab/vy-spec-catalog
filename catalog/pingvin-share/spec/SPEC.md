# Spec (generated; do not edit)

**Self-hosted file sharing platform where users upload files into expiring, optionally password-protected share links and collect uploads through reverse share links.**  (size M)

**Users:** member: Registered user who creates, manages and deletes own shares and reverse shares; admin: Administrator who manages users, all shares and runtime configuration; anonymous: Unauthenticated visitor who views shared files or uploads via reverse share links

**Scope:** registration and sign-in with password, LDAP or OAuth/OIDC providers, plus TOTP two-factor; JWT access tokens with refresh-token sessions and password reset by email; share lifecycle: create, chunked upload, complete, expire and delete with password and view limits; reverse shares: reusable anonymous upload links with expiration, size and use limits; chunked file storage on local disk or S3 with zip bundling and ClamAV scanning; runtime-editable admin configuration with defaults and secret masking

**Out of scope:** Next.js frontend internals and UI states; LDAP server and OAuth provider implementations; ClamAV daemon internals; multi-instance cache synchronization details (Redis option)

## accounts (ACC) - User accounts with password, LDAP and OAuth/OIDC sign-in, JWT access plus refresh tokens, TOTP and admin-managed user lifecycle.
- **User**: id, username, email, password, isAdmin, ldapDN, totpEnabled, totpSecret
- **RefreshToken**: id, token, expiresAt, userId, oauthIDToken
- **LoginToken**: token, expiresAt, userId, used
- **ResetPasswordToken**: token, expiresAt, userId
- **OAuthUser**: id, provider, providerUserId, userId
- `ACC-R01` The first registered user automatically becomes admin; registration can be disabled by the allowRegistration setting.
- `ACC-R02` Passwords are hashed with argon2 and are never returned by any endpoint.
- `ACC-R03` Sign-in accepts email or username; when password login is disabled the LDAP path is tried instead.
- `ACC-R04` LDAP users are upserted by distinguished name; the admin flag comes from membership in the configured admin group.
- `ACC-R05` OAuth providers (Google, GitHub, Discord, Microsoft, generic OIDC) link external identities to local users via OAuthUser records.
- `ACC-R06` Access tokens are JWTs valid for 15 minutes carrying sub, email, isAdmin and the refresh token id.
- `ACC-R07` Refresh tokens expire after the configured session duration (default 3 months), are deleted on sign-out, and are stored in an httpOnly SameSite=strict cookie.
- `ACC-R08` A TOTP-verified user receives a 5-minute single-use login token instead of session tokens; a valid TOTP code completes sign-in.
- `ACC-R09` Password reset issues a 1-hour token, replaces any previous token and is rejected for LDAP-managed accounts.
- `ACC-R10` Changing the password requires the current password and revokes all refresh tokens of the user.
- `ACC-R11` Sign-out deletes the refresh token and can redirect to the provider end-session endpoint for OIDC logins.
- `ACC-R12` Admins create users; a user created without password gets a random password sent by invite email.
- `ACC-R13` The last remaining admin cannot be deleted; deleting a user deletes all files of their shares.
- `ACC-R14` Username and email are unique per user; duplicates are rejected on creation and update.

**Stories:**
- `ACC-UC01` [P1] Visitor registers and becomes the first admin (ACC-R01, ACC-R02)
  - Given no users exist, when the first sign-up completes, then the user is created with isAdmin true
  - Given registration disabled, when sign-up is attempted, then it is rejected
- `ACC-UC02` [P1] Member signs in with email and password (ACC-R03, ACC-R06, ACC-R07)
  - Given valid credentials, when sign-in succeeds, then access and refresh tokens are issued and stored in cookies
  - Given wrong credentials, when sign-in is attempted, then it is rejected and rate limited
- `ACC-UC03` [P1] Member with TOTP enabled completes two-step sign-in (ACC-R08)
  - Given a TOTP-enabled user, when password sign-in succeeds, then only a login token is returned
  - Given a valid TOTP code within 5 minutes, when signIn/totp is called, then session tokens are issued and the login token is marked used
- `ACC-UC04` [P2] Member resets a forgotten password (ACC-R09)
  - Given a reset request, when the email is sent, then a 1-hour token is created and emailed
  - Given an LDAP user, when reset is requested, then it is rejected with a contact-admin message
- `ACC-UC05` [P2] Admin creates a user and the user is invited by email (ACC-R12, ACC-R13)
  - Given an admin, when a user is created without password, then a random password is generated and emailed
  - Given a single admin remains, when deleting that admin, then the operation is rejected

## shares (SHR) - Shares bundle uploaded files behind a unique id with expiration, optional password and view limits, completing locks uploads and notifies recipients.
- **Share**: id, name, uploadLocked, isZipReady, views, expiration, description, removedReason, creatorId, reverseShareId, storageProvider
- **ShareSecurity**: password, maxViews
- **ShareRecipient**: email, shareId
- States Share: uploading -> completed -> expired | removed
- `SHR-R01` A share id must be unique; its length is configurable via shareIdLength (default 8 characters).
- `SHR-R02` Share expiration is a concrete date or "never" (unix epoch 0); dates beyond share.maxExpiration are rejected unless the max is 0 (unlimited).
- `SHR-R03` A share starts unlocked for uploads; completing requires at least one file and sets uploadLocked.
- `SHR-R04` Completing a share with multiple files asynchronously builds a zip archive, except when S3 storage is enabled.
- `SHR-R05` Completing a share emails every recipient and, for reverse shares with notifications enabled, emails the reverse-share creator.
- `SHR-R06` Reverting completion unlocks uploads and clears the zip-ready flag.
- `SHR-R07` Viewing share content requires a valid share token JWT; password-protected shares additionally require the password via the token endpoint.
- `SHR-R08` maxViews caps total views; each issued share token increments the view counter and exceeding the cap is rejected.
- `SHR-R09` The share token embeds the share id and the share creation timestamp and expires together with the share.
- `SHR-R10` Expired shares and shares left uncompleted for more than 1 day are deleted by hourly cron jobs.
- `SHR-R11` Deleting a share removes all its files; shares without a creator can only be deleted by an admin.
- `SHR-R12` When malware scanning flags content, all share files are deleted and removedReason is set so later access returns not-found.
- `SHR-R13` Share management (complete, revert, delete) requires being the creator or an admin; creatorless shares are manageable by anyone but only admins can delete them.
- `SHR-R14` Share creation persists the share, its security settings and recipients in a single database write.
- `SHR-R15` Owner share listings show only completed, unexpired shares ordered by expiration descending.

**Stories:**
- `SHR-UC01` [P1] Member creates a share and uploads files then completes it (SHR-R01, SHR-R03, SHR-R04)
  - Given a unique share id, when the share is created, then it starts unlocked for uploads
  - Given at least one uploaded file, when complete is called, then uploads lock and a zip is built asynchronously
  - Given zero files, when complete is called, then it is rejected
- `SHR-UC02` [P1] Visitor opens a share link and downloads files (SHR-R07, SHR-R09)
  - Given an active share without password, when the visitor requests a token, then a share JWT is issued
  - Given an expired share, when the visitor requests it, then it returns not found
- `SHR-UC03` [P1] Member protects a share with password and view limit (SHR-R07, SHR-R08)
  - Given a password-protected share, when a visitor requests a token without password, then access is denied
  - Given maxViews reached, when another token is requested, then it is rejected as max views exceeded
- `SHR-UC04` [P2] Member shares files with email recipients (SHR-R05)
  - Given recipients on a share, when it is completed, then each recipient receives an email with the share URL
- `SHR-UC05` [P2] Member reverts a completed share to add more files (SHR-R06)
  - Given a completed share, when revert is called, then uploads unlock and the zip flag is cleared
- `SHR-UC06` [P3] Admin reviews all shares including anonymous ones (SHR-R10, SHR-R11)
  - Given expired or stale shares, when the hourly job runs, then they and their files are deleted

## files (FIL) - Files are uploaded in base64 chunks into per-share storage (local disk or S3), downloaded through share tokens and scanned by ClamAV.
- **File**: id, name, size, shareId, createdAt
- States File: uploading (.tmp-chunk) -> stored -> deleted
- `FIL-R01` Uploads arrive as base64 chunks; each chunk index must equal the expected index computed from bytes already on disk.
- `FIL-R02` Uploads are rejected when the share is already completed or when global or reverse-share size limits would be exceeded.
- `FIL-R03` Free disk space is verified before appending each chunk; insufficient space aborts the upload.
- `FIL-R04` The last chunk renames the temp file and creates the File record with the real byte size.
- `FIL-R05` Each share stores files under a directory keyed by share id; the storage provider (LOCAL or S3) is recorded on the share.
- `FIL-R06` Downloads stream the file with Content-Disposition attachment (or inline when requested) and a Content-Security-Policy sandbox header.
- `FIL-R07` File and zip access requires the same share token rules as viewing the share.
- `FIL-R08` Deleting a share, a reverse share or a user deletes every stored file of the affected shares.
- `FIL-R09` Temporary .tmp-chunk files older than 1 day are purged by a daily cron job.
- `FIL-R10` After share completion an asynchronous ClamAV scan removes infected shares entirely when malware is found.

**Stories:**
- `FIL-UC01` [P1] Member uploads a large file in chunks (FIL-R01, FIL-R04)
  - Given sequential chunks, when the last chunk arrives, then the temp file is renamed and a File record exists
  - Given a chunk arriving out of order, when it is received, then it is rejected with the expected index
- `FIL-UC02` [P1] Visitor downloads a file from a share (FIL-R06, FIL-R07)
  - Given a valid share token, when a file is requested, then it streams with attachment disposition and sandbox CSP
  - Given no share token on a protected share, when a file is requested, then access is denied
- `FIL-UC03` [P2] Upload respects size limits and disk space (FIL-R02, FIL-R03)
  - Given the share size limit reached, when another chunk arrives, then it is rejected with 413
  - Given insufficient disk space, when a chunk arrives, then the upload fails
- `FIL-UC04` [P2] Malicious upload is neutralized after completion (FIL-R10)
  - Given ClamAV enabled and an infected file, when the scan runs after completion, then all share files are deleted and the share is marked removed

## reverse-shares (RVS) - Reverse shares are reusable upload links created by users that let anonymous visitors submit files under controlled expiration, size and use limits.
- **ReverseShare**: token, shareExpiration, maxShareSize, sendEmailNotification, remainingUses, simplified, publicAccess, creatorId
- States ReverseShare: active -> exhausted | expired | deleted
- `RVS-R01` A reverse share is created by an authenticated user with an expiration, a maximum share size, a use count and an email notification flag.
- `RVS-R02` The reverse share maxShareSize cannot exceed the global share.maxSize setting.
- `RVS-R03` The reverse share expiration cannot exceed the configured share.maxExpiration.
- `RVS-R04` A valid reverse share token (stored in a cookie) allows unauthenticated users to create shares.
- `RVS-R05` Each completed share created through the token decrements remainingUses; the token becomes invalid at zero.
- `RVS-R06` Shares created via a reverse share inherit the reverse share's expiration date instead of their own.
- `RVS-R07` When publicAccess is false, the resulting share is only accessible to its creator and the reverse-share creator.
- `RVS-R08` Deleting a reverse share deletes all its shares and files; expired reverse shares are removed by a cron job.

**Stories:**
- `RVS-UC01` [P1] Member creates a reverse share link for file collection (RVS-R01, RVS-R02, RVS-R03)
  - Given a member, when a reverse share is created, then a unique token is returned
  - Given maxShareSize above the global limit, when created, then it is rejected
- `RVS-UC02` [P1] Anonymous visitor uploads files through a reverse share link (RVS-R04, RVS-R05, RVS-R06)
  - Given a valid token cookie, when an anonymous user creates and completes a share, then the share inherits the reverse share expiration and remainingUses decrements
  - Given remainingUses at zero, when a new share is attempted, then the token is rejected
- `RVS-UC03` [P2] Member lists and deletes own reverse shares (RVS-R08)
  - Given owned reverse shares, when listed, then only unexpired ones are returned
  - Given a reverse share, when deleted, then all its shares and files are removed

## admin-config (CFG) - Runtime configuration is stored as typed key-value entries editable only by admins, with YAML file and built-in defaults as fallback.
- **Config**: name, category, type, defaultValue, value, obscured, secret, locked, order
- `CFG-R01` Configuration is stored as key-value entries grouped by category and type, editable only by admins.
- `CFG-R02` Each entry carries a default value, an optional current value, and flags for secret and obscured display.
- `CFG-R03` Effective configuration resolves current value, then YAML file value, then the built-in default.
- `CFG-R04` Public (non-admin) config listing exposes only the values the frontend needs, never secret entries.
- `CFG-R05` Admins can send a test email and upload a PNG logo through dedicated endpoints.

**Stories:**
- `CFG-UC01` [P1] Admin updates runtime settings without redeploying (CFG-R01, CFG-R03)
  - Given an admin, when config values are patched, then subsequent requests use the new values
  - Given an unset value, when config is read, then the YAML or default value applies
- `CFG-UC02` [P2] Frontend loads public configuration anonymously (CFG-R04)
  - Given an anonymous visitor, when public config is listed, then only non-secret entries are returned
- `CFG-UC03` [P3] Admin verifies SMTP by sending a test email (CFG-R05)
  - Given SMTP configured, when test email is sent, then a test message is delivered to the given address

## Non-functional
- `NF01` All expiration comparisons use absolute timestamps; unix epoch 0 means "never expires".
- `NF02` Sensitive endpoints (sign-in, token issuance, share id availability) are throttled per IP.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit d5906ad on main; the project is archived upstream and the spec reflects its final state.
- `A02` Email delivery failures are logged but do not roll back share completion.

## Constraints
- **team**: na: upstream community project maintained by stonith404 contributors, no fixed delivery team
- **deadline**: na: continuous-release open-source project with no fixed deadline
- **budget_monthly**: na: self-hosted software; infrastructure cost is borne by each deployment operator
- **infra_allowed**: ['SQLite database via Prisma', 'local filesystem or S3-compatible object storage for share files', 'LDAP directory and OAuth2/OIDC identity providers', 'ClamAV daemon for malware scanning', 'SMTP server for notification and invite emails']
- **infra_forbidden**: ['proprietary or SaaS-only dependencies']

## Technical plan
- **api**: NestJS REST API with Prisma ORM over SQLite
- **client**: Next.js frontend served separately from the API
- **auth**: JWT access tokens (15 min) with refresh-token sessions, LDAP bind and OAuth2/OIDC providers, TOTP step-up
- **storage**: pluggable LOCAL filesystem or S3-compatible object storage per share
- **jobs**: node-cron style scheduled cleanup of expired shares plus async ClamAV scan on share completion
- `D01` NestJS API with Prisma over SQLite as the default datastore
  - because: zero-config self-hosting: a single file database matches the single-instance deployment model
  - rejected: requiring a separate database server for small installs
  - accepted_loss: SQLite limits concurrent writers on very large instances
  - revisit_when: multi-instance or high-concurrency deployments appear
- `D02` Chunked base64 uploads with strict index sequencing
  - because: resumable uploads over plain HTTP without multipart temp-file handling (FIL-R01)
  - rejected: single-shot multipart uploads
  - accepted_loss: base64 inflates payload size by roughly a third
  - revisit_when: very large files make the overhead unacceptable
- `D03` JWT access tokens plus long-lived refresh tokens with rotation on sign-out
  - because: short-lived access tokens limit exposure while refresh tokens carry the session duration (ACC-R06, ACC-R07)
  - rejected: session cookies as the only credential
  - accepted_loss: clients must implement token refresh
  - revisit_when: browser-only clients make cookie sessions preferable
- `D04` Pluggable storage provider recorded per share (LOCAL or S3)
  - because: operators choose disk or object storage without code changes (FIL-R05)
  - rejected: single hard-coded storage backend
  - accepted_loss: provider-specific edge cases must be handled per backend
  - revisit_when: additional providers (e.g. WebDAV) are requested

## Data model
- **User**: id, username, email, password, isAdmin, ldapDN, totpEnabled, totpSecret
  - userId -> RefreshToken (one-to-many)
  - userId -> LoginToken (one-to-many)
  - userId -> ResetPasswordToken (one-to-many)
  - userId -> OAuthUser (one-to-many)
  - creatorId -> Share (one-to-many)
  - creatorId -> ReverseShare (one-to-many)
- **RefreshToken**: id, token, expiresAt, userId, oauthIDToken
  - userId -> User (many-to-one)
- **LoginToken**: token, expiresAt, userId, used
  - userId -> User (many-to-one)
- **ResetPasswordToken**: token, expiresAt, userId
  - userId -> User (many-to-one)
- **OAuthUser**: id, provider, providerUserId, userId
  - userId -> User (many-to-one)
- **Config**: name, category, type, defaultValue, value, obscured, secret, locked, order
- **File**: id, name, size, shareId, createdAt
  - shareId -> Share (many-to-one)
- **Share**: id, name, uploadLocked, isZipReady, views, expiration, description, removedReason, creatorId, reverseShareId, storageProvider
  - creatorId -> User (many-to-one)
  - reverseShareId -> ReverseShare (many-to-one)
  - shareId -> File (one-to-many)
  - shareId -> ShareSecurity (one-to-one)
  - shareId -> ShareRecipient (one-to-many)
- **ShareSecurity**: password, maxViews
  - shareId -> Share (one-to-one)
- **ShareRecipient**: email, shareId
  - shareId -> Share (many-to-one)
- **ReverseShare**: token, shareExpiration, maxShareSize, sendEmailNotification, remainingUses, simplified, publicAccess, creatorId
  - creatorId -> User (many-to-one)
  - reverseShareId -> Share (one-to-many)

## Contracts
- Contract `rest-api` [http] shares -> pingvin-share web client (SHR-R01, SHR-R09, ACC-R06, ACC-R07)
  - idempotency: share tokens embed id and creation timestamp; chunk indexes must match expected sequence
- Contract `chunked-upload` [http] files -> pingvin-share web client (FIL-R01, FIL-R02, FIL-R03, FIL-R04)
  - idempotency: each chunk index must equal the expected index; the last chunk finalizes the File record
- Contract `malware-scan` [job] files -> ClamAV daemon (FIL-R10, SHR-R12)
  - idempotency: scan runs once per completed share; infected shares are deleted entirely
  - on_failure: scan findings remove all share files and set removedReason; scan errors leave the share pending
- Contract `scheduled-cleanup` [job] shares -> files (SHR-R10, RVS-R08, FIL-R08)
  - idempotency: hourly cron deletes expired shares and shares uncompleted for more than 1 day
  - on_failure: failed runs retry on the next hourly tick; affected shares remain until cleaned
- Contract `ldap-auth` [http] LDAP directory -> accounts (ACC-R03, ACC-R04)
  - idempotency: LDAP users are upserted by distinguished name; admin flag comes from group membership
- Contract `oauth-login` [http] OAuth2/OIDC providers -> accounts (ACC-R05, ACC-R11)
  - idempotency: external identities link to local users by provider plus providerUserId; duplicates rejected
- Contract `notification-email` [job] reverse-shares -> SMTP server (ACC-R12, RVS-R01)
  - idempotency: one email per event; reverse shares can flag sendEmailNotification
  - on_failure: email delivery failures are logged but do not roll back share completion (A02)

---
Gate status: OK
