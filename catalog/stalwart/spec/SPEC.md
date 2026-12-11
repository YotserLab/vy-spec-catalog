# Spec (generated; do not edit)

**Open-source mail and collaboration server (AGPL) exposing JMAP, IMAP, SMTP, CalDAV and CardDAV with per-account mailboxes, sieve filtering and domain-level policy.**  (size L)

**Users:** account_owner: Authenticated user who owns a mail account, manages mailboxes, emails, sieve scripts and identities; shared_principal: Group, resource or delegated user accessing another account's mail through mailbox ACLs; admin: Operator who provisions domains, principals and server-level configuration via the management API; mta_peer: External SMTP peer that delivers inbound mail or receives relayed outbound mail

**Scope:** JMAP session, authentication, capability filtering, state tokens, quotas and shared-account access; Mailbox lifecycle: special-use roles, unique sibling names, ACL rights, counters and guarded destruction; Email lifecycle: mailbox membership, keyword state, threading, blob import and limit validation; EmailSubmission envelope rules, local SMTP acceptance and undoable queued sends; SieveScript lifecycle: compile-on-write, single active script, reserved managed script; Principals, sender identities and domain-level mail policy (DKIM, DNS, sub-addressing, catch-all, relay)

**Out of scope:** IMAP, POP3, SMTP wire-protocol internals beyond the submission pipeline contract; CalDAV/CardDAV/WebDAV, EWS/Exchange and ActiveSync protocol details; Inbound spam classification, DKIM verification and DMARC report processing internals; Clustering, storage backends (RocksDB/FDB), TLS and deployment configuration; Web admin UI and SCIM provisioning details

## jmap-core (JM) - JMAP session, authentication, state preconditions, quotas and request-level concurrency rules shared by all object types.
- **Session**: api_url, accounts, primary_accounts, capabilities, state, username
- **AccessToken**: account_id, secondary_ids, oauth_scopes, capabilities
- States AccessToken: issued -> active -> expired | revoked
- `JM-R01` The session resource exposes the API base URL, the authenticated username, primary and secondary accounts, per-capability account maps and a session state token.
- `JM-R02` Capabilities advertised in the session are filtered by the access token's OAuth scopes; a token lacking a scope never sees the corresponding capability.
- `JM-R03` Each account entry advertises only the capabilities the token is allowed to use on that account, with account-specific limits (max mailboxes, emails, sieve scripts).
- `JM-R04` Shared (secondary) accounts appear in the session only when the token carries share rights for them, and method calls on them enforce mailbox ACLs per object.
- `JM-R05` Set responses carry a state token per collection; ifInState compares the client's token with the current state and a mismatch aborts the whole call with a stateMismatch error.
- `JM-R06` Mailbox/set and Email/set retry once on assertion failures caused by concurrent name claims so serialized create/update batches stay consistent.
- `JM-R07` Requests are bounded by configured limits on method calls per request and objects per set; exceeding them rejects or truncates the call per the JMAP limits.
- `JM-R08` Quota checks (disk usage, object counts per quota type) reject creates/updates with an overQuota error before any write is committed.
- `JM-R09` Change tokens (state) are monotonic change IDs per account and collection; Changes/get returns created, updated and destroyed id lists since a sinceState token.
- `JM-R10` Authentication accepts bearer access tokens; requests without a valid token are rejected before any method dispatch.
- `JM-R11` Blob/upload and import flows require a previously uploaded blob; a missing blobId yields a blobNotFound error and quota is checked against blob size.
- `JM-R12` EmailSubmission create on shared accounts requires the submit right on the target mailbox, enforced through mailbox ACLs.

**Stories:**
- `JM-UC01` [P1] Client discovers session and capabilities (JM-R01, JM-R02, JM-R03)
  - Given a valid access token, when the client fetches the session resource, then it receives accounts, capabilities filtered by its scopes and a state token
  - Given a token without the sieve scope, when the session is built, then sieve-related capabilities are absent
- `JM-UC02` [P1] Client performs an optimistic-concurrency write (JM-R05, JM-R07)
  - Given a client holding an old Email/set state, when another client modified emails meanwhile, then the set call fails with stateMismatch and nothing is applied
- `JM-UC03` [P2] User shares a folder with a colleague (JM-R04, JM-R12)
  - Given a mailbox shared with readItems/addItems, when the colleague calls Email/set targeting it, then adds succeed but deletes and submits are rejected by ACL checks

## mailbox (MB) - Mailbox lifecycle - special-use roles, unique names per parent, ACL sharing, counters and guarded destruction.
- **Mailbox**: id, name, parent_id, role, sort_order, total_emails, unread_emails, total_threads, unread_threads, acls, is_subscribed, metadata
- States Mailbox: live -> destroyed
- `MB-R01` Mailbox names must be non-empty and unique among siblings under the same parent, compared case-insensitively (folded), with concurrent creates in the same set deduplicated via claimed-name tracking.
- `MB-R02` Only one mailbox per account may hold a given special-use role (Inbox, Sent, Drafts, Junk, Trash, Archive etc.); creating or assigning a role already in use is rejected.
- `MB-R03` The role of the system folders Inbox, Trash and Junk cannot be changed, and they cannot be destroyed; only Trash/Junk may be assigned via role changes on other folders.
- `MB-R04` Destroying a mailbox is rejected when it still has child mailboxes or still contains emails, unless the onDestroyRemoveEmails argument asks to cascade.
- `MB-R05` With onDestroyRemoveEmails, messages that exist only in the destroyed mailbox are permanently deleted (their IMAP UIDs logged as vanished), while messages also in other mailboxes are only untagged from it.
- `MB-R06` Deleting a shared mailbox requires the Delete ACL, and cascading email removal additionally requires the RemoveItems ACL on the shared account.
- `MB-R07` Mailbox counters totalEmails, unreadEmails, totalThreads and unreadThreads are server-maintained and rejected as client-writable properties on update.
- `MB-R08` Moving or renaming a mailbox (parentId or name change) revalidates name uniqueness against the new parent and siblings.
- `MB-R09` A mailbox shared with other principals exposes rights (readItems, addItems, removeItems, setSeen, setKeywords, createChild, rename, submit, delete, share, setMetadata) through its ACL list and myRights.
- `MB-R10` Subscription state (isSubscribed) and metadata fields are client-writable without affecting the mailbox hierarchy rules.

**Stories:**
- `MB-UC01` [P1] User creates a folder tree (MB-R01, MB-R02, MB-R07)
  - Given an account with Inbox present, when a user creates a child mailbox named 'Receipts' under it, then the mailbox is created and its counters start at zero
  - Given a sibling already named 'receipts' under the same parent, when the user creates 'Receipts', then the create fails with alreadyExists naming the existing mailbox
- `MB-UC02` [P1] User deletes an empty folder (MB-R04, MB-R06)
  - Given a mailbox that still has child folders, when the user destroys it, then destruction is rejected with a hasChildren error
  - Given an empty mailbox, when the owner destroys it, then it is removed and its UID counter cleared
- `MB-UC03` [P2] Admin shares a folder with a colleague (MB-R09, MB-R06)
  - Given a mailbox with an ACL granting another principal readItems and addItems, when that principal opens the shared account, then myRights shows those rights and keyword writes are limited to them
- `MB-UC04` [P2] User purges a folder and its contents (MB-R04, MB-R05)
  - Given a mailbox with emails, when destroy is called with onDestroyRemoveEmails, then messages unique to it are deleted and messages in other folders are only removed from this mailbox

## email (EM) - Email lifecycle - mailbox membership, keyword state, threading, blob-backed import and shared-account ACL enforcement.
- **Email**: id, blob_id, thread_id, mailbox_ids, keywords, size, received_at, headers, body_parts
- **Thread**: id, email_ids, subject
- States Email: unread -> read -> unread
- `EM-R01` An Email must belong to at least one mailbox at all times; setting mailboxIds to an empty set is rejected with invalidProperties.
- `EM-R02` Keywords are a fixed set ($seen, $draft, $flagged, $answered, $forwarded, $junk, $notjunk, $deleted) plus custom keyword strings, applied as a boolean patch per mailbox membership.
- `EM-R03` Adding an email to the Junk mailbox or setting the $junk keyword marks it for spam-classifier training; removing it from Junk without landing in Trash, or clearing $junk, trains it as not-spam.
- `EM-R04` Toggling $seen on any mailbox membership updates the unread/seen counters of every mailbox the message currently belongs to.
- `EM-R05` Updating keywords or the $deleted keyword on a shared account requires the corresponding modify/remove-items rights on every mailbox the message is in.
- `EM-R06` Destroying an email requires delete rights on every mailbox it belongs to; a message that cannot be destroyed in every mailbox is reported notDestroyed instead.
- `EM-R07` An email referenced by an update or destroy inside the same Email/set request is rejected with willDestroy to avoid acting on pending deletions.
- `EM-R08` Server-enforced per-email limits (header section size, attachment totals, preview size) are validated on update and reject the change with the violating limit.
- `EM-R09` Email/set create accepts either inline properties or an imported RFC 5322 blob via blobId; blobs that do not parse as a message with known headers are rejected as invalidEmail.
- `EM-R10` Imported messages are grouped into a Thread by their Message-ID, In-Reply-To and References headers; replies attach to the thread of their parent.
- `EM-R11` Mailbox membership changes reserve a new IMAP UID per added mailbox and log vanished (mailbox, uid) pairs for removed memberships so IMAP clients stay consistent.
- `EM-R12` Creating an email into a mailbox requires addItems right on it, and listing keywords per mailbox is scoped to the actor's readable mailboxes on shared accounts.

**Stories:**
- `EM-UC01` [P1] Member files a message into folders (EM-R01, EM-R12, EM-R11)
  - Given an unread email in Inbox, when the user adds it to 'Receipts', then it appears in both mailboxes with a fresh UID and Inbox keeps its membership
  - Given an email in one mailbox, when the user clears all mailboxIds, then the update is rejected because a message must stay in at least one mailbox
- `EM-UC02` [P1] Member marks messages read and deletes trash (EM-R02, EM-R04, EM-R06)
  - Given an unread email, when the user sets $seen, then unread counters of its mailboxes decrement and the change is recorded
  - Given an email in Trash, when the user destroys it, then it is permanently deleted and its thread emptied if it was the last message
- `EM-UC03` [P2] User moves spam out of Junk to retrain classifier (EM-R03, EM-R05)
  - Given an email sitting in Junk, when the user moves it to Inbox, then a not-spam training signal is recorded for the classifier
  - Given an email in Junk, when the user sets $junk again, then a spam training signal is recorded
- `EM-UC04` [P2] Client imports an .eml file (EM-R09, EM-R10)
  - Given a valid RFC 5322 blob uploaded via Blob/upload, when Email/set creates with that blobId and target mailboxes, then the message is parsed, threaded by its headers and delivered to the mailboxes
  - Given a blob that is not a valid email, when import runs, then the create is rejected with invalidEmail

## submission (SB) - EmailSubmission lifecycle - envelope validation against identities, local SMTP acceptance and undoable queued sends.
- **EmailSubmission**: id, email_id, thread_id, identity_id, envelope_from, envelope_to, undo_status, delivery_status, queue_id
- **Identity**: id, name, email, reply_to, bcc, may_delete
- States EmailSubmission: queued -> unsent | sent
- `SB-R01` Creating an EmailSubmission requires both emailId and identityId; missing either is rejected with invalidProperties.
- `SB-R02` The envelope mailFrom address must match the identity's email address (case-insensitive); a mismatch is rejected as forbiddenFrom unless the message overrides it through a permitted path.
- `SB-R03` Recipients are derived from the email's To/Cc/Bcc headers when envelope rcptTo is absent; an email with no deliverable recipients is rejected as noRecipients.
- `SB-R04` Submission is validated through the server's own SMTP pipeline where MAIL FROM, RCPT TO and DATA are checked locally, and a rejected MAIL FROM or DATA aborts with forbiddenMailFrom or forbiddenToSend.
- `SB-R05` Each envelope recipient gets a deliveryStatus entry recording accepted or rejected; the message is queued only when DATA is accepted, and per-recipient SMTP replies are preserved for diagnostics.
- `SB-R06` A successfully queued submission gets undoStatus=pending while it sits in the MTA queue and undoStatus=final once delivery is final.
- `SB-R07` The only allowed update is setting undoStatus to canceled, which unqueues the message before it is sent; any other property change or undo value is rejected, and a message already sent cannot be unsent (cannotUnsend).
- `SB-R08` Destroying an EmailSubmission removes the record and clears its delivery results; the underlying email is untouched.
- `SB-R09` Identities define the permitted sender addresses; mayDelete controls whether the identity itself can be removed, and identity email is used as the default envelope sender.
- `SB-R10` Submission on a shared account requires the submit right on the target mailbox; without it the create is rejected.

**Stories:**
- `SB-UC01` [P1] User sends a composed message (SB-R01, SB-R02, SB-R03, SB-R04)
  - Given a draft email and the user's identity, when the client creates an EmailSubmission, then the envelope sender matches the identity, recipients are derived from headers and the message is queued via the local SMTP path
  - Given a mailFrom that does not match the identity email, when submission is attempted, then it is rejected as forbiddenFrom
- `SB-UC02` [P1] User recalls a queued message (SB-R06, SB-R07)
  - Given a submission with undoStatus=pending, when the client sets undoStatus=canceled, then the queued message is removed and the submission becomes unsent
  - Given a submission already delivered, when the client tries to cancel, then the update fails with cannotUnsend
- `SB-UC03` [P2] Partial recipient failure is reported (SB-R04, SB-R05)
  - Given recipients where one address is rejected by RCPT TO, when DATA is accepted for the others, then the submission succeeds and deliveryStatus records the failure per address

## sieve (SV) - SieveScript lifecycle - uploaded scripts compiled at rest, exactly one active script per account and a reserved managed script.
- **SieveScript**: id, name, blob_id, size, is_active, compiled_bytecode
- **ManagedScript**: id, name, active
- States SieveScript: stored -> active -> inactive -> destroyed
- `SV-R01` A SieveScript is created from an uploaded blob; on create the blob is mandatory and missing blobId is rejected with invalidProperties.
- `SV-R02` Script names must be non-empty on update, unique case-insensitively per account, and shorter than the configured max script name length; a missing name on create is auto-generated.
- `SV-R03` The name 'managed' is reserved for the system-managed script; users cannot create, rename or modify objects using it, and managed scripts cannot be edited or destroyed by clients.
- `SV-R04` Script content is validated by compiling the Sieve source at write time; syntax errors or oversized scripts are rejected as invalidSieve or tooLarge before storage.
- `SV-R05` Disk quota and the per-account sieve script count/size limits are enforced on create and update, rejecting with overQuota or tooLarge.
- `SV-R06` At most one user script is active per account; the active script id is stored on the account principal and activating one script implicitly deactivates the previous one.
- `SV-R07` The currently active script cannot be destroyed; the client must deactivate it first, otherwise destroy fails with sieveIsActive.
- `SV-R08` isActive is a set-style property rather than a stored field; successful creates and updates report the effective active flag in the response properties.
- `SV-R09` Sieve scripts execute on inbound message delivery (fileinto, flags, redirect, vacation, keep etc.) using the compiled bytecode stored with the script.
- `SV-R10` The managed script is system-owned, regenerated from configuration, and excluded from normal client mutation paths.

**Stories:**
- `SV-UC01` [P1] User uploads and activates a filter script (SV-R01, SV-R02, SV-R04, SV-R06)
  - Given a valid sieve blob, when the user creates a SieveScript named 'work-filters' with isActive=true, then the script compiles, is stored and becomes the account's single active script
  - Given a script with a syntax error, when create is attempted, then it is rejected with invalidSieve and nothing is stored
- `SV-UC02` [P1] User switches active scripts (SV-R06, SV-R07)
  - Given script A active, when the user activates script B, then B becomes active and A is deactivated atomically in the same set
  - Given the active script, when the user tries to destroy it, then the destroy fails until it is deactivated
- `SV-UC03` [P2] Inbound mail is filtered by the active script (SV-R09)
  - Given an active script with a vacation rule, when a message is delivered to the account, then the script's actions (fileinto, flags, vacation reply) are applied to the message

## accounts (AC) - Principals, identities and domains - account types, sender identities with defaults and domain-level mail policy configuration.
- **Principal**: id, type, name, description, email, timezone, capabilities, accounts
- **Identity**: id, name, email, reply_to, bcc, text_signature, html_signature, may_delete
- **Domain**: name, aliases, enable, dkim_management, dns_management, catch_all_address, sub_addressing, allow_relaying
- States Principal: provisioned -> active -> suspended
- States Identity: created -> used -> deleted
- `AC-R01` Every JMAP account maps to a Principal whose type is one of individual, group, resource, location or other; group and resource principals back shared mailboxes.
- `AC-R02` The session lists accounts a token may use as primary or secondary entries, each filtered by the capabilities granted on that account.
- `AC-R03` Identities are sender profiles owned by an account; creating one defaults name to empty, replyTo/bcc/signatures to empty and mayDelete to true.
- `AC-R04` An identity's email address is the permitted envelope sender for EmailSubmission; submission from an address not bound to an identity is rejected.
- `AC-R05` Identities with mayDelete=false cannot be destroyed by clients, protecting system-provisioned sender addresses.
- `AC-R06` Domains are configured objects (not JMAP account data) carrying enable flag, aliases, certificate/DKIM/DNS management modes, catch-all address, sub-addressing policy and allowRelaying.
- `AC-R07` Sub-addressing controls whether plus-addressed or detail addresses (user+tag@domain) are accepted for a domain.
- `AC-R08` A catch-all address on a domain receives mail for otherwise unknown recipients when enabled.
- `AC-R09` allowRelaying on a domain permits outbound relay for its users through the SMTP submission path.
- `AC-R10` DKIM and DNS management modes on a domain decide whether the server auto-generates DKIM keys and publishes/validates DNS records for it.

**Stories:**
- `AC-UC01` [P1] Admin provisions a domain for a company (AC-R06, AC-R07, AC-R10)
  - Given a new domain entry with DKIM management enabled, when mail is sent from it, then the server signs with the domain's DKIM key and publishes required DNS records
  - Given sub-addressing enabled, when mail arrives for user+news@domain, then it is delivered to the user mailbox
- `AC-UC02` [P1] User adds a sender identity (AC-R03, AC-R04)
  - Given an account, when the user creates an Identity with email 'sales@corp.com', then submissions can use that address as envelope sender
- `AC-UC03` [P2] User cannot delete a protected identity (AC-R05)
  - Given an identity with mayDelete=false, when the client issues a destroy, then it is rejected and the identity remains

## Non-functional
- `NF01` All writes go through a batch/change-log model so every mutation is recorded with a monotonically increasing change id per account and collection.
- `NF02` JMAP state tokens let clients do optimistic concurrency; stale states abort writes with stateMismatch instead of silent overwrites.
- `NF03` Mailbox and email counters are maintained incrementally by the store layer rather than recomputed per request.
- `NF04` Sieve scripts are compiled to bytecode at write time so inbound delivery never parses source.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream stalwartlabs/mail-server at commit efe45e298babd96a7c20118bdb465990ff73a754 on the main branch, covering crates/jmap, crates/jmap-proto, crates/email, crates/sieve and crates/registry.
- `A02` Quota, script size and name length limits are server configuration values; the rules cite the enforcement points, not concrete numbers.
- `A03` Domain objects are managed through the management API/registry rather than JMAP account methods; only their fields relevant to mail flow are specified.

## Constraints
- **team**: Stalwart Labs maintainers plus open-source contributors (AGPL)
- **deadline**: na: continuous open-source releases, no fixed deadline
- **budget_monthly**: na: self-hosted open-source; infrastructure budget belongs to each adopter
- **infra_allowed**: ['Single Rust binary (no runtime dependencies)', 'RocksDB or FoundationDB or SQLite local store', 'PostgreSQL or MySQL remote store', 'S3-compatible or Azure blob storage', 'Redis for caching and pub/sub', 'Meilisearch, Elasticsearch or OpenSearch for full-text search', "Let's Encrypt or external ACME CA for TLS certificates", 'Docker container image']

## Technical plan
- **language**: Single Rust binary (stalwart mail server), AGPL-3.0
- **protocols**: JMAP primary; IMAP4, SMTP submission, CalDAV and CardDAV bridges
- **storage**: Pluggable store: RocksDB, FoundationDB or SQLite locally; PostgreSQL or MySQL remotely
- **blobs**: Pluggable blob storage: filesystem, S3-compatible or Azure Blob
- **search**: Pluggable full-text: built-in engine, Meilisearch, Elasticsearch, OpenSearch, PostgreSQL or MySQL
- **cache**: Redis for caching and pub/sub
- **tls**: ACME/Let's Encrypt certificate automation per domain
- **management**: Management API/registry for domains, principals and server configuration
- `D01` Ship one self-contained Rust binary with pluggable storage, blob and search backends instead of separate services per concern
  - because: Operators get a single deployable artifact while still choosing database, blob store and search engine per environment (constraints.infra_allowed).
  - rejected: Splitting mail, JMAP, search and management into separately deployed services
  - accepted_loss: All subsystems share one release cycle and one process failure domain
  - revisit_when: Scale or isolation requirements force process separation
- `D02` Make JMAP the primary API and derive IMAP/SMTP/CalDAV/CardDAV behavior on top of the same account data
  - because: JMAP gives push-friendly session, state tokens and batch semantics that legacy protocols cannot express (JM-R01, JM-R05, JM-R09).
  - rejected: Building each protocol as an independent stack with its own data model
  - accepted_loss: Protocol parity bugs surface as JMAP-correct but IMAP-quirky behavior
  - revisit_when: A protocol diverges enough to need its own storage path
- `D03` Record every mutation in a per-account, per-collection change log with monotonic change ids powering state tokens
  - because: Clients get optimistic concurrency and efficient sync via ifInState and Changes/get instead of polling (NF01, NF02, JM-R09).
  - rejected: Timestamp-based or request-scoped consistency checks
  - accepted_loss: Every write pays change-log bookkeeping and storage grows with history
  - revisit_when: Change-log retention becomes a storage cost problem
- `D04` Compile Sieve scripts to bytecode at write time and keep at most one active user script per account
  - because: Inbound delivery never parses source and quota/size limits are enforced once at write (NF04, SV-R04, SV-R06).
  - rejected: Interpreting Sieve source on every inbound message
  - accepted_loss: Script debugging requires inspecting bytecode or re-uploading source
  - revisit_when: Sieve dialect extensions outgrow the compiler

## Data model
- **Principal**: id, type, name, description, email, timezone, capabilities, accounts
  - account_id -> AccessToken (one-to-many)
  - id -> Identity (one-to-many)
- **Identity**: id, name, email, reply_to, bcc, text_signature, html_signature, may_delete
  - identity_id -> EmailSubmission (one-to-many)
- **Domain**: name, aliases, enable, dkim_management, dns_management, catch_all_address, sub_addressing, allow_relaying
- **Email**: id, blob_id, thread_id, mailbox_ids, keywords, size, received_at, headers, body_parts
  - thread_id -> Thread (many-to-one)
  - mailbox_ids -> Mailbox (many-to-many)
  - email_id -> EmailSubmission (one-to-many)
- **Thread**: id, email_ids, subject
  - email_ids -> Email (one-to-many)
  - thread_id -> EmailSubmission (one-to-many)
- **Session**: api_url, accounts, primary_accounts, capabilities, state, username
  - accounts -> Principal (many-to-many)
  - state -> AccessToken (one-to-one)
- **AccessToken**: account_id, secondary_ids, oauth_scopes, capabilities
  - account_id -> Principal (many-to-one)
  - state -> Session (one-to-one)
- **Mailbox**: id, name, parent_id, role, sort_order, total_emails, unread_emails, total_threads, unread_threads, acls, is_subscribed, metadata
  - parent_id -> Mailbox (many-to-one)
  - mailbox_ids -> Email (one-to-many)
- **SieveScript**: id, name, blob_id, size, is_active, compiled_bytecode
- **ManagedScript**: id, name, active
- **EmailSubmission**: id, email_id, thread_id, identity_id, envelope_from, envelope_to, undo_status, delivery_status, queue_id
  - email_id -> Email (many-to-one)
  - thread_id -> Thread (many-to-one)
  - identity_id -> Identity (many-to-one)

## Contracts
- Contract `jmap-session-api` [http] jmap-core -> jmap-clients (s, e, s, s, i, o, n,  , d, i, s, c, o, v, e, r, y,  , a, n, d,  , c, a, p, a, b, i, l, i, t, y,  , f, i, l, t, e, r, i, n, g,  , -, >,  , J, M, -, R, 0, 1, ,,  , J, M, -, R, 0, 2, ;,  , s, h, a, r, e, d,  , a, c, c, o, u, n, t, s,  , r, e, q, u, i, r, e,  , s, h, a, r, e,  , r, i, g, h, t, s,  , -, >,  , J, M, -, R, 0, 4, ;,  , b, e, a, r, e, r,  , t, o, k, e, n,  , a, u, t, h,  , -, >,  , J, M, -, R, 1, 0)
  - idempotency: Set responses carry per-collection state tokens; ifInState aborts stale writes with stateMismatch (JM-R05, JM-R09)
- Contract `email-submission-queue` [queue] submission -> destination-mta (e, n, v, e, l, o, p, e,  , s, e, n, d, e, r,  , m, u, s, t,  , m, a, t, c, h,  , i, d, e, n, t, i, t, y,  , -, >,  , S, B, -, R, 0, 2, ;,  , r, e, c, i, p, i, e, n, t, s,  , d, e, r, i, v, e, d,  , f, r, o, m,  , h, e, a, d, e, r, s,  , -, >,  , S, B, -, R, 0, 3, ;,  , s, u, b, m, i, t,  , r, i, g, h, t,  , o, n,  , s, h, a, r, e, d,  , a, c, c, o, u, n, t, s,  , -, >,  , S, B, -, R, 1, 0)
  - idempotency: Each envelope recipient gets its own deliveryStatus entry; queued sends can be undone while undoStatus=pending (SB-R05, SB-R06)
  - on_failure: Per-recipient deliveryStatus records accepted or rejected; failed recipients do not silently drop (SB-R05)
- Contract `inbound-smtp-ingest` [queue] mta-peers -> email -> sieve (m, a, i, l, b, o, x,  , m, e, m, b, e, r, s, h, i, p,  , r, e, q, u, i, r, e, d,  , -, >,  , E, M, -, R, 0, 1, ;,  , s, i, e, v, e,  , r, u, n, s,  , o, n,  , i, n, b, o, u, n, d,  , d, e, l, i, v, e, r, y,  , -, >,  , S, V, -, R, 0, 9, ;,  , i, m, p, o, r, t,  , v, i, a,  , b, l, o, b, I, d,  , -, >,  , J, M, -, R, 1, 1)
  - idempotency: Inbound messages are imported as blobs and grouped into threads by Message-ID headers; re-delivery dedupes on message identity (EM-R09, EM-R10)
  - on_failure: Rejected messages get an SMTP error at the protocol layer; nothing is partially stored (EM-R01, EM-R08)
- Contract `sieve-write-pipeline` [job] sieve -> email (c, o, m, p, i, l, e, -, o, n, -, w, r, i, t, e,  , -, >,  , S, V, -, R, 0, 4, ;,  , s, i, n, g, l, e,  , a, c, t, i, v, e,  , s, c, r, i, p, t,  , -, >,  , S, V, -, R, 0, 6, ;,  , r, e, s, e, r, v, e, d,  , m, a, n, a, g, e, d,  , s, c, r, i, p, t,  , -, >,  , S, V, -, R, 0, 5, ,,  , S, V, -, R, 1, 0)
  - idempotency: Script content is compiled once at write; the active script id is stored per account (SV-R04, SV-R06)
  - on_failure: Compile errors reject the write; the previously active script keeps serving inbound mail (SV-R04, SV-R07)
- Contract `management-api` [http] accounts -> admin-console (d, o, m, a, i, n,  , p, o, l, i, c, y,  , f, i, e, l, d, s,  , -, >,  , A, C, -, R, 0, 6, ., ., A, C, -, R, 1, 0, ;,  , i, d, e, n, t, i, t, y,  , s, e, n, d, e, r,  , r, u, l, e, s,  , -, >,  , A, C, -, R, 0, 3, ., ., A, C, -, R, 0, 5)
  - idempotency: Domain and principal updates are registry writes validated by enable flags and management modes (AC-R06, AC-R07)
- Contract `blob-storage-io` [http] jmap-core -> blob-storage (b, l, o, b, -, b, a, c, k, e, d,  , e, m, a, i, l,  , i, m, p, o, r, t,  , -, >,  , E, M, -, R, 0, 9, ;,  , b, l, o, b, I, d,  , r, e, q, u, i, r, e, m, e, n, t,  , -, >,  , J, M, -, R, 1, 1)
  - idempotency: Blob upload must precede use; a missing blobId yields an error, never a partial object (JM-R11)

---
Gate status: OK
