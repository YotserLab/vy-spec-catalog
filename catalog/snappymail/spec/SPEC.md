# Spec (generated; do not edit)

**Self-hosted multilingual webmail client (PHP) that reads, composes and organizes email over IMAP/SMTP, manages contacts and Sieve filters, and is configurable per domain by an admin.**  (size M)

**Users:** mailbox_user: Authenticated email user who reads, organizes, composes and deletes their own mail, manages contacts and filters, and configures identities and additional accounts; admin: Administrator who manages mail domains, aliases, extensions, themes and plugin properties

**Scope:** email account login, session and persistent sign-me tokens, additional accounts and account switching; message listing, search, sorting, threading, flags, move/copy/delete, read receipts and attachments; message composition, drafts, sending over SMTP, sent-folder storage and spam learning flags; IMAP folder lifecycle, subscription, checkable flags, metadata and ACLs; address books, contacts, suggestions, frequency autosave and CardDAV sync; Sieve filter scripts management; admin domain management, aliases, whitelist, autoconfig discovery and protocol tests

**Out of scope:** IMAP, SMTP and Sieve protocol implementation details and MIME parsing internals; user authentication backends beyond the login flow (LDAP auth, OAuth providers, fail2ban integration config); PGP/GnuPG and S/MIME key management internals beyond signature verification on read; session storage mechanics, CSRF token generation and cache backend internals; bundled plugin implementations and JavaScript client internals

## accounts (ACC) - Mailbox login, credential resolution, session and sign-me tokens, additional accounts and identities.
- **MainAccount**: email, imap_user, smtp_user, domain, password, sign_me
- States MainAccount: logged_out -> logged_in -> logged_out
- `ACC-R01` Login requires an email containing '@' and a non-empty password; plugin hooks may rewrite email, IMAP/SMTP usernames and password before validation.
- `ACC-R02` An email without '@' is completed by host-derived domain discovery when enabled, else by the configured default domain, else login fails as invalid input.
- `ACC-R03` Per-domain settings may rewrite the username sent to IMAP and SMTP independently of the login email.
- `ACC-R04` A successful main login stores the account under the session token and issues an auth token; a sign-me token enables re-login without re-entering the password.
- `ACC-R05` Additional accounts require the AdditionalAccounts capability, must pass a real IMAP login, and store passwords encrypted with a key derived from the main account.
- `ACC-R06` Switching to an additional account requires it to exist for the main account and to pass an IMAP connection test.
- `ACC-R07` Additional accounts cannot duplicate the main account email or an already registered additional account email.
- `ACC-R08` Identities are per-account send profiles with name, signature and reply-to; a first identity is auto-created from account data when none exist.
- `ACC-R09` Account and identity sort order is persisted per user in local settings.
- `ACC-R10` Logout clears session, auth and additional-account tokens for the requested scope.

**Stories:**
- `ACC-UC01` [P1] User logs in with email and password to access the mailbox (ACC-R01, ACC-R02, ACC-R03, ACC-R04)
  - Given a valid email and password for a configured domain, when login succeeds, then an auth token and session are issued
  - Given an email without domain and determine_user_domain enabled, when the host resolves a known domain, then the email is completed before login
  - Given an empty password, when login is attempted, then invalid input is returned
- `ACC-UC02` [P2] User adds and switches between additional mail accounts (ACC-R05, ACC-R06, ACC-R07)
  - Given the AdditionalAccounts capability, when a new account passes IMAP login, then it is stored encrypted and listed
  - Given a stored additional account, when the user switches to it, then an IMAP test runs and the additional auth token is set
  - Given an email equal to an existing account, when adding it, then AccountAlreadyExists is returned
- `ACC-UC03` [P2] User manages send identities (ACC-R08, ACC-R09)
  - Given no identities, when identities are listed, then one is derived from account data
  - Given multiple identities, when sort order is saved, then the persisted order is used on next load

## messages (MSG) - Message listing, viewing, flagging, move/copy/delete, composition, drafts, SMTP sending and attachments.
- **Draft**: folder, uid, message_id
- **Attachment**: hash, filename, mimetype, size
- `MSG-R01` Message listing requires a folder and supports offset/limit pagination, text search, sort field and optional threading with algorithm selection.
- `MSG-R02` The hide-deleted user setting filters deleted-flagged messages out of listings.
- `MSG-R03` Sending composes a MIME message and submits it via SMTP; bad SMTP credentials surface an auth error and other failures a generic send error.
- `MSG-R04` After a successful send, a copy is appended to the requested save folder; on failure it retries the configured Sent folder, and the stored copy strips BCC recipients.
- `MSG-R05` Sending with draft info sets the ANSWERED flag on reply drafts or FORWARDED on forwards, then deletes the draft message from its folder.
- `MSG-R06` Saving a draft appends the message with the SEEN flag to the target folder and deletes the previous draft UID when provided.
- `MSG-R07` Message deletion expunges messages immediately on the IMAP server; the app returns the updated folder hash.
- `MSG-R08` Moving messages optionally marks them SEEN first, applies JUNK/NOTJUNK learning flags when requested, then moves them and returns the source folder hash.
- `MSG-R09` Copying messages duplicates them into the target folder without removing the originals.
- `MSG-R10` Compose attachments are stored in per-account temporary file storage and are deleted after a successful send.
- `MSG-R11` Reading a message auto-verifies S/MIME and PGP signatures when configured and attaches the verification result to the message payload.
- `MSG-R12` A read receipt is sent as a separate composed message when requested by the original sender.
- `MSG-R13` Setting seen/flagged/deleted/keyword updates the corresponding IMAP flags on the selected messages.
- `MSG-R14` After sending, recipients are added to the address book frequency list unless contacts autosave is disabled.

**Stories:**
- `MSG-UC01` [P1] User lists and reads messages in a folder (MSG-R01, MSG-R02, MSG-R11)
  - Given a folder with messages, when the list is requested with limit and offset, then a paginated list with sort and search is returned
  - Given a signed message and auto-verify enabled, when the message is opened, then signature verification runs and the result is exposed
- `MSG-UC02` [P1] User composes and sends an email (MSG-R03, MSG-R04, MSG-R05, MSG-R10, MSG-R14)
  - Given a composed message, when send succeeds, then SMTP submission happens, a copy lands in the save folder and the draft is removed
  - Given BCC recipients, when the sent copy is stored, then BCC headers are stripped
  - Given SMTP auth failure, when sending, then an auth error is returned and no copy is stored
- `MSG-UC03` [P1] User organizes messages by flags and folder moves (MSG-R07, MSG-R08, MSG-R09, MSG-R13)
  - Given selected messages, when moved with markAsRead, then they are flagged SEEN, moved and the folder hash returned
  - Given messages marked as spam learning, when moved, then JUNK is set and NOTJUNK cleared (or the inverse for ham)
  - Given a delete request, when executed, then messages are expunged from the folder
- `MSG-UC04` [P2] User saves and resumes a draft (MSG-R06, MSG-R10)
  - Given a compose in progress, when saved as draft, then the message is appended with SEEN and the previous draft UID is removed

## folders (FLD) - IMAP folder lifecycle, subscription, checkable flags, metadata, ACLs and system folders.
- **Folder**: name, parent, delimiter, subscribed, checkable, special_use, metadata, acl
- States Folder: created -> subscribed -> renamed -> deleted
- `FLD-R01` Folder creation takes a name, optional parent and subscribe flag and returns the created folder information.
- `FLD-R02` Folder settings combine subscribe/unsubscribe, checkable flag and Kolab metadata updates in one call.
- `FLD-R03` Folder rename updates the checkable-folder list so children keep their new paths.
- `FLD-R04` Deleting a non-empty folder fails with a dedicated non-empty-folder error; empty folders are removed.
- `FLD-R05` Clearing a folder deletes all messages inside it.
- `FLD-R06` Checkable folders are stored per account in local settings as a unique JSON list.
- `FLD-R07` Folder metadata is set as key/value pairs through the IMAP metadata extension; an empty value removes the key.
- `FLD-R08` Folder ACLs can be listed, set per user and deleted when the server supports the ACL extension.
- `FLD-R09` System folder refresh recalculates special-use folders (sent, drafts, trash, junk) from server capabilities.
- `FLD-R10` Folder information and multiply-information endpoints expose status, flags and quotas per folder.

**Stories:**
- `FLD-UC01` [P1] User creates, renames and deletes folders (FLD-R01, FLD-R03, FLD-R04)
  - Given a folder name and parent, when created, then the folder exists and subscription follows the flag
  - Given a checkable folder renamed, when the rename completes, then checkable entries point to the new path
  - Given a non-empty folder, when deleted, then a non-empty error is returned
- `FLD-UC02` [P2] User subscribes and marks folders for checking (FLD-R02, FLD-R06)
  - Given a folder, when marked checkable, then it is added to the persisted checkable list
  - Given a folder, when unsubscribed, then it disappears from default listings
- `FLD-UC03` [P3] User manages shared folder ACLs (FLD-R08)
  - Given a folder with ACL support, when rights are set for a user, then the ACL is updated on the server

## contacts (CBT) - Address books, vCard contacts, autocomplete suggestions, frequency autosave and CardDAV sync.
- **AddressBook**: driver, active, sync_mode, sync_url, sync_user
- `CBT-R01` Contacts are stored as vCards with denormalized fields and are listed with offset/limit pagination and text search.
- `CBT-R02` Suggestions return contact matches capped at a configurable limit (default 20).
- `CBT-R03` Sending mail increments the frequency counter of each recipient email and, when autosave is enabled, creates a contact for unknown recipients.
- `CBT-R04` Auto-created contacts split the display name into first and last name fields in the vCard.
- `CBT-R05` Contact autosave can be disabled per user or globally via configuration.
- `CBT-R06` CardDAV sync stores mode, URL, user and password per account; a dummy password placeholder preserves the stored secret.
- `CBT-R07` Contacts sync runs as a streaming operation that reports progress to the client.
- `CBT-R08` Export produces a vCard download of the address book.
- `CBT-R09` Deleting contacts removes them together with their frequency records.

**Stories:**
- `CBT-UC01` [P1] User searches and manages contacts (CBT-R01, CBT-R02, CBT-R08, CBT-R09)
  - Given contacts in the book, when searched, then a paginated filtered list is returned
  - Given selected contacts, when exported, then a vCard file is produced
- `CBT-UC02` [P1] Recipients are learned into the address book on send (CBT-R03, CBT-R04, CBT-R05)
  - Given a sent message, when autosave is enabled, then unknown recipients become contacts and all recipients gain frequency
  - Given autosave disabled, when sending, then no contacts are created
- `CBT-UC03` [P2] User syncs contacts with a CardDAV server (CBT-R06, CBT-R07)
  - Given sync credentials, when saved with a dummy password, then the previously stored password is kept
  - Given a sync request, when executed, then progress is streamed and the book is synchronized

## sieve (SIE) - Sieve filter script listing, saving, activation and deletion over the Sieve protocol.
- **SieveModule**: name
- `SIE-R01` All filter operations require the Sieve capability on the account; without it the action returns false.
- `SIE-R02` Listing filters returns the server modules plus each script with name, active flag and body, sorted by name.
- `SIE-R03` A default empty script named after the application is offered when the server has no scripts.
- `SIE-R04` Saving a filter stores the raw script body under the given name via PutScript.
- `SIE-R05` Activating a filter sets it as the single active script; an empty name disables all active scripts.
- `SIE-R06` Deleting a filter removes the script only when it exists on the server.

**Stories:**
- `SIE-UC01` [P1] User manages Sieve filter scripts (SIE-R01, SIE-R02, SIE-R04, SIE-R05, SIE-R06)
  - Given Sieve capability, when filters are listed, then modules and scripts with active flags are returned
  - Given a script name, when activated, then it becomes the only active script
  - Given a script without Sieve capability, when any operation runs, then false is returned
- `SIE-UC02` [P2] User edits and saves filter rules (SIE-R03, SIE-R04)
  - Given no scripts on the server, when filters are listed, then a default empty script is offered
  - Given edited script body, when saved, then the script is uploaded under its name

## admin (ADM) - Admin management of mail domains, aliases, whitelists, autoconfig discovery and protocol tests.
- **Domain**: name, imap_settings, smtp_settings, sieve_settings, whitelist, aliases, disabled
- States Domain: created -> enabled -> disabled -> deleted
- `ADM-R01` Every admin action requires a logged-in admin session or fails.
- `ADM-R02` Domains support load, list (optionally including aliases), create-or-update save, delete and enable/disable.
- `ADM-R03` Each domain can have aliases that map additional email domains to the same settings.
- `ADM-R04` A domain match preview resolves a username to email, IMAP login, domain name and whitelist result without authenticating.
- `ADM-R05` Autoconfig discovery probes MX, SRV, autodiscover and well-known endpoints for a test address and returns the found configuration.
- `ADM-R06` Domain test connects IMAP, SMTP and Sieve with optional credentials and reports connect and auth capabilities or per-service errors.
- `ADM-R07` When SMTP is configured to use PHP mail(), the test only checks that the mail function exists.
- `ADM-R08` Whitelist validation on a domain decides whether a login email is permitted for that domain.

**Stories:**
- `ADM-UC01` [P1] Admin creates and configures a mail domain (ADM-R01, ADM-R02, ADM-R03, ADM-R08)
  - Given admin session, when a domain is saved with IMAP/SMTP settings, then it is stored and listed
  - Given a whitelist configured, when a login email is checked, then the whitelist result is returned
- `ADM-UC02` [P2] Admin tests domain connectivity (ADM-R06, ADM-R07)
  - Given domain settings, when tested with credentials, then IMAP/SMTP/Sieve connect and auth capabilities are returned
  - Given PHP mail SMTP mode, when tested, then only mail() function availability is reported
- `ADM-UC03` [P2] Admin discovers autoconfig for a domain (ADM-R05)
  - Given a domain, when autoconfig is requested, then MX/SRV/autodiscover probes return a usable configuration or null

## Non-functional
- `NF01` Message list requests are cached by a hash combining query params and folder etag; unchanged requests are served from cache.
- `NF02` Sensitive values (passwords of additional accounts) are stored encrypted under a key derived from the main account.
- `NF03` Sieve capabilities, contacts, additional accounts and other features are gated by per-account capability checks, not just UI hiding.
- `NF04` Authentication and error events are written to the application log and sensitive values such as passwords are masked before logging.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream the-djmaze/snappymail master at commit d1da382d6f2ae6c2a57ca88a0f63db920f84e927.
- `A02` Coverage focuses on the six core domains; protocol internals and plugin implementations are out of scope.
- `A03` Trash behavior is delegated to IMAP folders and client moves; no application-level trash domain was found.

## Constraints
- **team**: na: upstream is maintained by a single lead author (djmaze) with community contributors; no fixed delivery team
- **deadline**: na: continuously released open-source project with no fixed delivery deadline
- **budget_monthly**: na: self-hosted PHP app; no dedicated infrastructure budget upstream
- **infra_allowed**: ['PHP-capable web server (Apache/nginx + PHP-FPM)', 'IMAP and SMTP mail servers', 'Sieve and CardDAV endpoints', 'file storage or PDO-compatible database (MySQL/MariaDB)']
- **infra_forbidden**: ['kubernetes', 'kafka', 'service-mesh', 'microservices']

## Technical plan
- **backend**: PHP web application (RainLoop-derived SnappyMail) serving JSON API endpoints and server-rendered pages
- **frontend**: vanilla JavaScript SPA bundled with Rollup/gulp
- **storage**: file-based storage backend with optional PDO (MySQL/MariaDB) persistence for accounts, contacts and settings
- **integrations**: IMAP/SMTP/Sieve/CardDAV plugin drivers; per-domain admin configuration
- `D01` Keep mail state on the IMAP server; the app stores only UI state (checkable folders, sort order, draft pointers) locally
  - because: Single source of truth for messages is the mailbox; NF01 caches listings by folder etag to stay cheap
  - rejected: Mirroring full mailboxes into a local database
  - accepted_loss: Every listing hits IMAP unless the etag cache is fresh; no offline mail access
  - revisit_when: Offline-first mail reading becomes a requirement
- `D02` Pluggable protocol drivers for IMAP, SMTP, Sieve and CardDAV behind capability checks
  - because: NF03: features are gated by per-account capabilities, not UI hiding; servers differ widely
  - rejected: Hard-coding a single mail stack
  - accepted_loss: Capability matrix must be probed per account; unsupported features degrade silently to false
  - revisit_when: A protocol needs semantics beyond the current driver contract
- `D03` Encrypt additional-account passwords with a key derived from the main account password
  - because: NF02: stored credentials must not be recoverable without the main account
  - rejected: Storing additional-account passwords in plaintext or a server-wide key
  - accepted_loss: Changing the main password invalidates stored additional-account secrets
  - revisit_when: A proper secret-management backend is introduced

## Data model
- **MainAccount**: email, imap_user, smtp_user, domain, password, sign_me
  - account -> Folder (one-to-many)
  - account -> AddressBook (one-to-many)
  - account -> SieveModule (one-to-many)
  - account -> Draft (one-to-many)
- **Domain**: name, imap_settings, smtp_settings, sieve_settings, whitelist, aliases, disabled
  - domain -> MainAccount (one-to-many)
- **AddressBook**: driver, active, sync_mode, sync_url, sync_user
  - account -> MainAccount (many-to-one)
- **Folder**: name, parent, delimiter, subscribed, checkable, special_use, metadata, acl
  - account -> MainAccount (many-to-one)
  - parent -> Folder (many-to-one)
- **Draft**: folder, uid, message_id
  - folder -> Folder (many-to-one)
- **Attachment**: hash, filename, mimetype, size
  - message -> Draft (many-to-one)
- **SieveModule**: name
  - account -> MainAccount (many-to-one)

## Contracts
- Contract `imap_mailbox` [event] IMAP server -> messages -> folders (MSG-R01, MSG-R07, MSG-R13, FLD-R10, FLD-R09)
  - idempotency: Folder etag hash caching (NF01); uid-based message identity; flag updates are idempotent IMAP STORE ops
  - on_failure: Listing failures surface per-request errors; cached etag data is served only when unchanged (NF01)
- Contract `smtp_send` [job] messages -> SMTP server (MSG-R03, MSG-R04, MSG-R05, MSG-R10)
  - idempotency: Each send composes a fresh MIME message; retries target the configured Sent folder (MSG-R04)
  - on_failure: SMTP auth errors surface as auth error, other failures as generic send error; draft stays saved (MSG-R03, MSG-R06)
- Contract `sieve_scripts` [http] sieve -> Sieve server (SIE-R01, SIE-R02, SIE-R04, SIE-R05, SIE-R06)
  - idempotency: PutScript stores body under script name; single active script pointer (SIE-R04, SIE-R05)
- Contract `carddav_contacts` [http] contacts -> CardDAV server (CBT-R06, CBT-R07, CBT-R08)
  - idempotency: Streaming sync with progress reporting; dummy password placeholder preserves stored secret (CBT-R06, CBT-R07)
- Contract `admin_domain_config` [screen] admin -> accounts (ADM-R01, ADM-R02, ADM-R03, ADM-R08)
  - idempotency: Domain create-or-update is a single save endpoint; aliases map extra domains to same settings (ADM-R02, ADM-R03)

---
Gate status: OK
