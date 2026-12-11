# Spec (generated; do not edit)

**Mail server that accepts SMTP mail for hosted domains and routes it through a mailet pipeline to local mailboxes or remote MTAs.**  (size M)

**Users:** administrator: Operator managing domains, users, aliases, quotas and server configuration via webadmin, CLI or JMX; user: Mailbox owner authenticating over IMAP, JMAP, ManageSieve or SMTP submission with own credentials; remote_mta: External mail server submitting inbound mail or receiving relayed outbound mail over SMTP; api_client: Programmatic client using the JMAP or webadmin REST API

**Scope:** domain name validation and the hosted-domain list; user accounts, username rules and password verification; recipient rewrite table mappings (forward, group, alias, domain, regex, error); mailbox hierarchy, default folders, ACL rights and quotas; SMTP ingress relay rules and the local/remote delivery pipeline; per-user Sieve scripts and their activation lifecycle

**Out of scope:** IMAP, JMAP, POP3 and ManageSieve protocol wire details (only their interaction with stored data is modeled); mailet/matcher authoring and the full XML pipeline configuration surface; webadmin UI screens and OIDC authentication flows; specific storage backends (Cassandra, JPA, PostgreSQL, blob) — behavior is described at the API level; DKIM signing configuration details and S/MIME

## domains (DOM) - Local domains hosted by the server — validation of domain names and the domain list that decides which recipients are local.
- **Domain**: domainName, normalizedDomainName
- **DomainList**: domains
- `DOM-R01` A domain name is at most 253 characters, may be wrapped in brackets for address literals, and each dot-separated part is at most 63 characters of letters, digits, '-' or '_'.
- `DOM-R02` No domain part may start or end with '-' or '_', and no part may be empty; the last part must not consist only of digits unless it is a valid IP address literal.
- `DOM-R03` Non-ASCII domains are converted with IDNA; domains containing IDNA deviation characters (sharp s, final sigma, zero-width joiner/non-joiner) are rejected because IDNA2003 and IDNA2008 would resolve them differently.
- `DOM-R04` Punycode A-labels (xn--) are decoded back to Unicode and the decoded form must itself round-trip through IDNA after lower-casing, otherwise the domain is rejected.
- `DOM-R05` Domain comparison and storage are case-insensitive — the normalized form is the lower-cased domain, so 'Example.COM' equals 'example.com'.
- `DOM-R06` The server maintains a domain list; a recipient is local only when its domain is in the list, and the special 'localhost' domain always exists.
- `DOM-R07` Domains are added to and removed from the list independently; removing a domain does not delete its users or mailboxes, but new mail for it stops being treated as local.

**Stories:**
- `DOM-UC01` [P1] Admin registers a hosted domain so its users can receive mail (DOM-R01, DOM-R06)
  - Given no domain 'example.com' in the list, when the admin adds it, then recipients @example.com are treated as local
  - Given the domain was removed, when mail arrives for user@example.com, then it is no longer delivered locally
- `DOM-UC02` [P2] Admin adds an internationalized domain name (DOM-R03, DOM-R04)
  - Given the domain 'münchen.de', when it is parsed, then it is stored in its IDNA/punycode-normalized form
  - Given a domain containing a zero-width joiner, when parsed, then it is rejected as an IDNA deviation
- `DOM-UC03` [P3] Sender uses a malformed domain in MAIL FROM (DOM-R01, DOM-R02, DOM-R05)
  - Given the domain '-bad.com', when an address is parsed, then it is rejected because a part cannot start with '-'
  - Given 'EXAMPLE.com' and 'example.com', when compared, then they are equal

## accounts (USR) - User accounts keyed by username (local part + domain), password verification and password changes.
- **User**: username, password
- **Username**: localPart, domainPart
- `USR-R01` A username is 'localpart@domain' or a bare local part; the full form is at most 255 characters and the local part may not be empty, contain '@' or exceed the address length limit.
- `USR-R02` The local part is stored lower-cased; usernames are compared case-insensitively.
- `USR-R03` A local part cannot start with '-' or '$' and, when it has no domain part, cannot be the ACL special names 'anyone', 'authenticated' or 'owner' — such names would corrupt mailbox ACL entries.
- `USR-R04` The domain part of a username must itself be a valid Domain per the domain rules; 'user@' with an invalid domain is rejected.
- `USR-R05` Users are added with a password, looked up by username, updated and removed through the user repository; a user must exist before it can be updated.
- `USR-R06` Password verification compares the supplied password against the stored one and never exposes the stored value; setting a password performs no strength checks.
- `USR-R07` Usernames without a domain part are allowed and represent users not tied to a hosted domain (used by some protocols and internal flows).
- `USR-R08` The delimiter '+' in a local part enables subaddressing — 'user+tag@domain' still identifies user 'user@domain' for delivery purposes.

**Stories:**
- `USR-UC01` [P1] Admin creates a user account for a hosted domain (USR-R01, USR-R04, USR-R05)
  - Given domain 'example.com' exists, when the admin adds user 'alice@example.com' with a password, then the account can authenticate
  - Given username 'alice@' with an invalid domain, when adding the user, then it is rejected
- `USR-UC02` [P1] User authenticates over SMTP/IMAP with username and password (USR-R02, USR-R06)
  - Given user 'Alice@Example.com' stored as lowercase, when 'alice@example.com' authenticates, then verification succeeds
  - Given a wrong password, when authentication is attempted, then it fails without revealing the stored password
- `USR-UC03` [P2] Admin removes a user account (USR-R05)
  - Given an existing user, when the admin removes it, then authentication for that username fails and the user no longer exists
- `USR-UC04` [P3] Mail is sent to a subaddressed recipient (USR-R08)
  - Given user 'bob@example.com', when mail arrives for 'bob+newsletter@example.com', then it is delivered to bob's mailbox (or the folder directive when allowed)

## aliases (ALI) - Recipient rewrite table mapping local addresses to forwards, groups, aliases, domains, regex rules or errors.
- **MappingSource**: user, domain
- **Mapping**: type, value
- **Mappings**: resolvedSet
- `ALI-R01` Every mapping has a source (a user local part or a whole domain) and a type — Address (default), Regex, Domain, DomainAlias, Error, Forward, Group or Alias — each written with a distinguishing prefix except Address.
- `ALI-R02` Resolving a recipient address (user, domain) returns the set of mappings configured for that exact source; sources without mappings yield an empty result.
- `ALI-R03` Domain mappings rewrite only the domain part of the recipient; DomainAlias mappings behave like Domain but let the user act as if the alias were their own address.
- `ALI-R04` Regex mappings apply a regular expression rewrite to the recipient address; a regex that fails to compile or match is rejected at configuration time.
- `ALI-R05` Error mappings abort resolution with an ErrorMappingException; mappings that recurse (an alias pointing to another mapped address) are followed up to a fixed depth limit, and exceeding it throws TooManyMappingException to prevent infinite loops.
- `ALI-R06` Forward mappings replace the source address with another address (the mail is forwarded); Group mappings replace the source with each registered member address; Alias mappings replace it with a user-owned address the user can act as.
- `ALI-R07` The mapping types considered during resolution can be restricted via an EnumSet, allowing callers to resolve only forwards, only errors, etc.
- `ALI-R08` Mappings are managed per server through add/remove operations for each type; duplicate mappings are not stored twice.
- `ALI-R09` When a user is renamed or deleted, the rewrite table entries referencing that user are updated or removed by dedicated maintenance steps.

**Stories:**
- `ALI-UC01` [P1] Admin forwards all mail for a local part to an external address (ALI-R01, ALI-R02, ALI-R06)
  - Given mapping source 'info@example.com' of type Forward to 'team@gmail.com', when mail arrives for info@example.com, then it is re-addressed to team@gmail.com
- `ALI-UC02` [P1] Admin creates a group address that expands to members (ALI-R06, ALI-R05)
  - Given group mapping 'staff@example.com' listing three members, when mail arrives, then three copies are produced, one per member
- `ALI-UC03` [P2] Admin rejects mail for a retired address (ALI-R05)
  - Given error mapping 'old@example.com', when mail arrives, then resolution throws an error mapping and the delivery fails with a DSN
  - Given alias 'a@x' forwards to 'b@x' which forwards back to 'a@x', when resolved, then recursion stops at the depth limit with TooManyMappingException
- `ALI-UC04` [P2] Admin maps a whole domain to another domain (ALI-R03)
  - Given domain mapping for 'old.com' -> 'new.com', when mail arrives for 'user@old.com', then it is re-addressed to 'user@new.com'
- `ALI-UC05` [P3] Admin configures a regex rewrite (ALI-R04)
  - Given regex mapping 'support-(.*)@example.com' -> 'help@\1', when mail arrives for 'support-eu@example.com', then it is re-addressed to 'help@eu'

## mailboxes (MBX) - Mailbox hierarchy per user — folder paths and validation, default folders, ACL rights, quotas and rename/delete semantics.
- **Mailbox**: mailboxId, path, name, uidValidity, uidNext, highestModSeq
- **MailboxPath**: namespace, user, name
- **MailboxACL**: path, entries
- **CurrentQuotas**: count, size
- `MBX-R01` Every user mailbox lives in the '#private' namespace under the user's username; the folder name cannot contain control characters, '%', '*', CR, LF or NUL, cannot start with '#', and is at most 200 characters.
- `MBX-R02` The folder delimiter defaults to '.' (configurable); a hierarchy path cannot contain an empty part when split by the delimiter.
- `MBX-R03` Each user is provisioned with default mailboxes INBOX, Outbox, Sent, Trash, Drafts, Archive and Spam.
- `MBX-R04` Creating a mailbox may optionally create a subscription for it; deleting a mailbox removes it permanently along with its messages.
- `MBX-R05` Renaming a mailbox moves it (and its children when the backend supports it) and can optionally rename associated subscriptions; the result lists every mailbox that was renamed.
- `MBX-R06` Mailbox ACLs grant rights per user, group ('$' prefix), negative entry ('-' prefix) or special names 'anyone', 'authenticated' and 'owner', with rights drawn from administer, expunge, insert, createMailbox, lookup, post, read, writeSeenFlag, deleteMessages, write and deleteMailbox.
- `MBX-R07` Quotas are tracked as a message count and a total size per mailbox; exceeding a quota rejects new deliveries with OverQuotaException.
- `MBX-R08` INBOX is a reserved mailbox name per user — the inbox path is always MailboxPath.inbox(user) and cannot collide with other folders.
- `MBX-R09` Subaddressing lets a sender target a folder via 'user+folder@domain' — when allowed, the message is filed into that folder instead of INBOX; disallowed targets, empty directives and the Templates folder fall back to INBOX.
- `MBX-R10` Mailbox names are validated when the path is asserted acceptable; relaxed validation mode exists only as a test escape hatch and is not a production behavior.

**Stories:**
- `MBX-UC01` [P1] User creates a custom folder and moves mail into it (MBX-R01, MBX-R02, MBX-R04)
  - Given user 'alice@example.com', when she creates mailbox 'Receipts' under '#private', then the folder appears in her mailbox list
  - Given folder name 'Bad%Name', when created, then it is rejected for forbidden characters
- `MBX-UC02` [P1] Remote MTA delivers inbound mail to the recipient's INBOX (MBX-R03, MBX-R08)
  - Given user 'bob@example.com' with default mailboxes, when mail arrives for him, then it is appended to his INBOX
- `MBX-UC03` [P2] User shares a folder read-only with a colleague via ACL (MBX-R06)
  - Given mailbox 'Shared', when ACL entry for 'carol@example.com' grants read+lookup, then carol can list and read but not insert or delete
- `MBX-UC04` [P2] User renames a folder hierarchy (MBX-R05)
  - Given folder 'Old.Name' with children, when renamed to 'New', then every affected mailbox path is reported in the result
- `MBX-UC05` [P3] Sender files mail directly into a folder via subaddress (MBX-R09)
  - Given 'alice+Receipts@example.com' is allowed, when mail arrives, then it is stored in 'Receipts' instead of INBOX
  - Given the target folder is 'Templates', when mail arrives, then it falls back to INBOX

## routing (RTE) - SMTP ingress rules and the mailet pipeline that routes accepted mail to local mailboxes or remote MTAs, with bounces for failures.
- **SMTPSession**: remoteIP, heloName, mailFrom, rcptToList, relayingAllowed, authenticatedUser
- **Mail**: sender, recipients, attributes
- **MailetProcessor**: name, matchers, mailets
- States Mail: accepted (queued) -> delivered locally | relayed remotely | bounced | failed (after retries exhausted)
- `RTE-R01` During SMTP RCPT TO, a recipient on a hosted domain is always accepted; a recipient on a remote domain is accepted only when the session is allowed to relay — by client IP in the relay list or by successful SMTP AUTH.
- `RTE-R02` When relaying is not allowed, RCPT TO for a non-local recipient is rejected — 'relaying denied' (550) for sessions that never attempted AUTH, or 'Authentication Required' when AUTH was announced but the session is still unauthorized; MAIL FROM and DATA are never reached for that recipient.
- `RTE-R03` Fast-fail checks can reject sessions before DATA — resolvable HELO/EHLO, reverse DNS matching HELO, valid sender domain, maximum recipients, duplicate recipient suppression, DNS blacklists and spam traps.
- `RTE-R04` Accepted mail enters the queue and passes through the mailet pipeline (recipient rewrite, matchers, LocalDelivery for local recipients, RemoteDelivery for remote ones).
- `RTE-R05` LocalDelivery appends each message to the recipient's INBOX mailbox after running the user's Sieve script and honoring subaddress folder directives; it retries per its configured retry count on mailbox errors.
- `RTE-R06` RemoteDelivery resolves the recipient domain's MX records (falling back to configured gateway hosts tried in order), attempts delivery with configurable delay patterns and retries, and marks the message for lowest priority on DNS-problem retries when enabled.
- `RTE-R07` When remote delivery retries are exhausted, the failed recipients go to a bounce processor (the default is a DSN bounce message to the sender); on partial delivery, success and bounce processors each handle their recipient subset.
- `RTE-R08` Loop prevention stops a message that would re-enter the same processing path; messages identified as already processed are not re-delivered.
- `RTE-R09` A message whose sender or recipients fail address validation during SMTP dialogue is rejected with a 5xx reply before queueing.
- `RTE-R10` NotifySender/NotifyPostmaster mailets send notification emails when delivery permanently fails or when configured conditions match; DSNBounce generates delivery status notifications.

**Stories:**
- `RTE-UC01` [P1] Remote MTA delivers mail for a hosted user (RTE-R01, RTE-R04, RTE-R05)
  - Given recipient 'alice@example.com' on a hosted domain, when an external MTA submits the message, then RCPT TO is accepted and the mail is appended to Alice's INBOX
- `RTE-UC02` [P1] Local user sends mail to an external address after SMTP AUTH (RTE-R01, RTE-R02, RTE-R06)
  - Given an unauthenticated session from a non-relay IP, when RCPT TO 'someone@gmail.com' is issued, then it is rejected as relaying denied
  - Given the same session after successful AUTH, when RCPT TO 'someone@gmail.com' is issued, then it is accepted and later relayed via MX lookup
- `RTE-UC03` [P2] Remote delivery fails permanently and sender gets a bounce (RTE-R06, RTE-R07, RTE-R10)
  - Given all MX hosts refuse delivery after maxRetries, when retries are exhausted, then a DSN bounce is generated for the failed recipients
  - Given 2 of 3 recipients delivered, when the third fails permanently, then only the failed recipient is bounced
- `RTE-UC04` [P2] Spam trap or blacklisted sender is rejected fast (RTE-R03)
  - Given the connecting IP is on a configured DNS blacklist, when the session starts, then it is rejected before MAIL FROM
- `RTE-UC05` [P3] Mail loops back to the same server (RTE-R08)
  - Given a message already processed once re-enters the pipeline, when the loop-prevention matcher runs, then the message is dropped instead of re-delivered

## sieve (SIV) - Per-user Sieve filtering scripts managed over the ManageSieve protocol — upload, activation, quota and deletion rules.
- **SieveScript**: username, scriptName, content, isActive, activationDate
- **ScriptName**: value
- **SieveQuotaRepository**: spaceUsed
- States SieveScript: inactive -> active (exactly one active script per user at a time)
- `SIV-R01` Sieve scripts are stored per user; each script has a name and content, and a user can hold multiple named scripts but only one active script at a time.
- `SIV-R02` Activating a script makes it the single active script for that user and records the activation date; deactivating leaves no active script.
- `SIV-R03` The active script cannot be deleted — it must be deactivated or another script activated first; deleting a non-existent script fails with ScriptNotFound.
- `SIV-R04` Renaming a script fails if the target name already exists (DuplicateException) or the source does not exist.
- `SIV-R05` Uploading a script checks available quota via haveSpace and rejects with QuotaExceededException when the user's sieve quota is insufficient; the caller is responsible for validating script syntax before storage.
- `SIV-R06` During local delivery, the user's active Sieve script runs on each message and can file, reject or modify it before it reaches the mailbox.
- `SIV-R07` Scripts are accessed through the ManageSieve protocol with SASL authentication as the owning user; a user can only manage their own scripts.
- `SIV-R08` A 'no script' marker represents the absence of any script for a user; listing scripts returns summaries (name, size, isActive) rather than content.

**Stories:**
- `SIV-UC01` [P1] User uploads a Sieve script and activates it (SIV-R01, SIV-R02)
  - Given user 'alice@example.com' with no scripts, when she uploads 'spam.sieve' and activates it, then incoming mail is filtered by that script
  - Given script 'a.sieve' is active, when she activates 'b.sieve', then only 'b.sieve' is active
- `SIV-UC02` [P1] User tries to delete the active script (SIV-R03)
  - Given 'spam.sieve' is active, when the user deletes it, then the operation fails with IsActiveException
  - Given the user deactivates it first, when she deletes it, then it is removed
- `SIV-UC03` [P2] User exceeds sieve storage quota (SIV-R05)
  - Given the user's sieve quota is nearly full, when she uploads a large script, then QuotaExceededException is raised and nothing is stored
- `SIV-UC04` [P2] Incoming mail is filed by the active Sieve script (SIV-R06)
  - Given active script 'file-receipts', when mail with subject 'Receipt' arrives, then the script files it into the Receipts folder instead of INBOX
- `SIV-UC05` [P3] User renames a script to an existing name (SIV-R04)
  - Given scripts 'a.sieve' and 'b.sieve' exist, when 'a' is renamed to 'b', then DuplicateException is raised

## Non-functional
- `NF01` Mail processing is asynchronous through a persistent queue; mailets process messages with configurable retry counts.
- `NF02` Recipient rewrite resolution is recursive with a depth limit to prevent infinite alias loops.
- `NF03` Quotas (mailbox message count/size, sieve storage, global quotas) reject operations that would exceed them.
- `NF04` The server supports clustering backends (Cassandra, JPA, PostgreSQL) behind the same repository APIs.

## Assumptions (assumed, not confirmed)
- `A01` Spec describes upstream behavior at commit caed338 on master; coverage is partial (core domain/user/alias/mailbox/routing/Sieve behavior; protocol internals and webadmin REST endpoints not exhaustively modeled).
- `A02` JMAP (RFC 8620/8621) is treated as an alternative API surface over the same mailboxes; its method-level rules are out of scope.
- `A03` Spam filtering (SpamAssassin, Rspamd, SPF checks) is configurable via mailets and treated as pipeline plugins rather than core rules.

## Constraints
- **team**: Apache James project community (Apache Software Foundation)
- **deadline**: na: continuous upstream development, no release deadline
- **budget_monthly**: na: open-source Apache project, no budget data
- **infra_allowed**: ['java', 'maven', 'netty', 'cassandra', 'postgresql', 'jpa', 'rabbitmq', 'pulsar', 'redis', 'docker']
- **infra_forbidden**: ['kafka']

## Technical plan
- **language**: Java 21, Maven multi-module build
- **framework**: Apache James server modules (core, mailet, mailbox, protocols) wired with Guice
- **protocols**: SMTP, IMAP, POP3, LMTP, ManageSieve, JMAP over Netty
- **queue**: Persistent mail queue with pluggable backends (RabbitMQ, Pulsar, memory)
- **storage**: Pluggable repository backends: Cassandra, JPA, PostgreSQL, in-memory; blob store optional
- **deployment**: Guice-based application distributions; Docker images and a distributed-app for clustering
- `D01` Process accepted mail asynchronously through a persistent queue and a configurable mailet pipeline
  - because: Inbound SMTP cannot block on delivery; mailets retry with configurable counts and the pipeline composes rewrite, match and delivery steps (NF01, RTE-R04, RTE-R05)
  - rejected: Synchronous delivery inside the SMTP session
  - accepted_loss: Delivery is eventually consistent; senders get acceptance before final delivery
  - revisit_when: Queue backends cannot sustain required throughput for large deployments
- `D02` Resolve recipient rewrites recursively through the mapping table with a fixed depth limit
  - because: Forward, group, alias, domain and regex mappings can chain; unbounded recursion would loop forever (NF02, ALI-R05)
  - rejected: Single-pass non-recursive resolution
  - accepted_loss: Deeply chained aliases fail with TooManyMappingException instead of resolving
  - revisit_when: Real deployments need chains deeper than the configured limit
- `D03` Keep domains, users, mailboxes, aliases and quotas behind repository APIs with pluggable Cassandra, JPA and PostgreSQL backends
  - because: Operators choose storage per deployment while behavior stays identical; mailbox data can also persist through event-store backends (NF04)
  - rejected: A single hard-coded database schema
  - accepted_loss: Repository abstraction limits backend-specific query optimizations
  - revisit_when: A backend cannot implement a repository contract efficiently
- `D04` Enforce mailbox, sieve and global quotas inside the storage layer, rejecting with OverQuotaException
  - because: Quota checks must be atomic with the write they guard, including deliveries and script uploads (NF03, MBX-R07, SIV-R05)
  - rejected: Quota checks in protocol handlers before storage
  - accepted_loss: Quota accounting adds overhead to every mailbox mutation
  - revisit_when: Quota precision requirements exceed what storage-level counters provide

## Data model
- **User**: username: string unique case-insensitive, password: string hashed
  - username -> Username (many-to-one)
  - user -> MailboxPath (one-to-many)
  - username -> SieveScript (one-to-many)
  - authenticatedUser -> SMTPSession (one-to-many)
  - user -> MappingSource (one-to-many)
- **Username**: localPart: string lower-cased, domainPart: string
  - domainPart -> Domain (many-to-one)
- **MappingSource**: user: string local part, domain: string
  - user -> User (many-to-one)
  - domain -> Domain (many-to-one)
- **Mapping**: type: enum Address|Regex|Domain|DomainAlias|Error|Forward|Group|Alias, value: string
- **Mappings**: resolvedSet: set of Mapping
  - resolvedSet -> Mapping (one-to-many)
- **Domain**: domainName: string, normalizedDomainName: string lower-cased IDNA
  - domainName -> DomainList (many-to-one)
  - domainPart -> Username (one-to-many)
  - domain -> MappingSource (one-to-many)
- **DomainList**: domains: set of Domain
  - domains -> Domain (one-to-many)
- **Mailbox**: mailboxId: uuid, path: MailboxPath, name: string, uidValidity: int, uidNext: int, highestModSeq: int
  - path -> MailboxPath (many-to-one)
  - path -> MailboxACL (one-to-many)
  - mailboxId -> CurrentQuotas (one-to-one)
- **MailboxPath**: namespace: string #private, user: string, name: string hierarchy path
  - user -> User (many-to-one)
- **MailboxACL**: path: MailboxPath, entries: map user|group|special -> rights
  - path -> MailboxPath (many-to-one)
- **CurrentQuotas**: count: int messages, size: int bytes
  - mailboxId -> Mailbox (many-to-one)
- **SMTPSession**: remoteIP: string, heloName: string, mailFrom: address, rcptToList: list, relayingAllowed: bool, authenticatedUser: string
  - authenticatedUser -> User (many-to-one)
  - session -> Mail (one-to-many)
- **Mail**: sender: address, recipients: list, attributes: map
- **MailetProcessor**: name: string, matchers: list, mailets: list
  - pipeline -> Mail (one-to-many)
- **SieveScript**: username: string, scriptName: string, content: script, isActive: bool, activationDate: datetime
  - username -> User (many-to-one)
- **ScriptName**: value: string
- **SieveQuotaRepository**: spaceUsed: int

## Contracts
- Contract `smtp_ingress` [http] ['remote MTA servers', 'mail clients'] -> routing (S, M, T, P,  , d, i, a, l, o, g, u, e,  , v, a, l, i, d, a, t, e, s,  , s, e, n, d, e, r, ,,  , r, e, c, i, p, i, e, n, t, s,  , a, n, d,  , r, e, l, a, y,  , p, e, r, m, i, s, s, i, o, n,  , b, e, f, o, r, e,  , q, u, e, u, e, i, n, g,  , -, >,  , R, T, E, -, R, 0, 1, ,,  , R, T, E, -, R, 0, 2, ,,  , R, T, E, -, R, 0, 3, ,,  , R, T, E, -, R, 0, 9)
  - idempotency: na: SMTP sessions are per-connection; duplicate recipients are suppressed by fast-fail checks (RTE-R03)
- Contract `mailet_pipeline` [queue] ['routing'] -> aliases -> mailboxes -> sieve (Q, u, e, u, e, d,  , m, a, i, l,  , f, l, o, w, s,  , t, h, r, o, u, g, h,  , r, e, w, r, i, t, e, ,,  , m, a, t, c, h, e, r, s, ,,  , s, i, e, v, e,  , f, i, l, t, e, r, i, n, g,  , a, n, d,  , l, o, c, a, l,  , d, e, l, i, v, e, r, y,  , -, >,  , R, T, E, -, R, 0, 4, ,,  , R, T, E, -, R, 0, 5, ,,  , A, L, I, -, R, 0, 5, ,,  , S, I, V, -, R, 0, 6, ,,  , M, B, X, -, R, 0, 9)
  - idempotency: Loop prevention drops messages that re-enter the same path; per-recipient processing makes partial delivery safe (RTE-R08)
  - on_failure: Mailbox errors retry per mailet retry count; exhausted retries route failed recipients to bounce processing (RTE-R05, RTE-R07)
- Contract `remote_delivery` [job] ['routing'] -> remote MTA servers (R, e, m, o, t, e,  , d, e, l, i, v, e, r, y,  , r, e, s, o, l, v, e, s,  , M, X,  , r, e, c, o, r, d, s, ,,  , r, e, t, r, i, e, s,  , w, i, t, h,  , b, a, c, k, o, f, f,  , a, n, d,  , g, e, n, e, r, a, t, e, s,  , b, o, u, n, c, e,  , n, o, t, i, f, i, c, a, t, i, o, n, s,  , -, >,  , R, T, E, -, R, 0, 6, ,,  , R, T, E, -, R, 0, 7, ,,  , R, T, E, -, R, 0, 8, ,,  , R, T, E, -, R, 1, 0)
  - idempotency: Delivery attempts follow configured delay patterns; MX fallback and gateway hosts make retries deterministic (RTE-R06)
  - on_failure: Exhausted retries send DSN bounces only to failed recipients; partial delivery bounces just the failed subset (RTE-R07, RTE-R10)
- Contract `managesieve_api` [http] ['mail clients'] -> sieve (M, a, n, a, g, e, S, i, e, v, e,  , s, t, o, r, e, s, ,,  , a, c, t, i, v, a, t, e, s, ,,  , r, e, n, a, m, e, s,  , a, n, d,  , d, e, l, e, t, e, s,  , p, e, r, -, u, s, e, r,  , s, c, r, i, p, t, s,  , u, n, d, e, r,  , q, u, o, t, a,  , -, >,  , S, I, V, -, R, 0, 1, ., ., S, I, V, -, R, 0, 5, ,,  , S, I, V, -, R, 0, 7, ,,  , S, I, V, -, R, 0, 8)
  - idempotency: na: script operations are per-user CRUD; activation is an atomic single-active-script switch (SIV-R02)
- Contract `jmap_api` [http] ['JMAP clients'] -> mailboxes -> accounts (J, M, A, P,  , e, x, p, o, s, e, s,  , t, h, e,  , s, a, m, e,  , m, a, i, l, b, o, x, e, s, ,,  , q, u, o, t, a, s,  , a, n, d,  , c, r, e, d, e, n, t, i, a, l, s,  , a, s,  , t, h, e,  , p, r, o, t, o, c, o, l,  , A, P, I, s,  , -, >,  , U, S, R, -, R, 0, 5, ,,  , U, S, R, -, R, 0, 6, ,,  , M, B, X, -, R, 0, 7)
  - idempotency: na: JMAP methods map onto the same mailbox and account repositories (A02)
- Contract `webadmin_api` [http] ['administrators'] -> domains -> accounts -> aliases -> mailboxes -> sieve (A, d, m, i, n, i, s, t, r, a, t, o, r, s,  , m, a, n, a, g, e,  , d, o, m, a, i, n, s, ,,  , u, s, e, r, s, ,,  , m, a, p, p, i, n, g, s,  , a, n, d,  , q, u, o, t, a, s,  , t, h, r, o, u, g, h,  , w, e, b, a, d, m, i, n, ,,  , C, L, I,  , o, r,  , J, M, X,  , -, >,  , D, O, M, -, R, 0, 6, ,,  , U, S, R, -, R, 0, 5, ,,  , A, L, I, -, R, 0, 8, ,,  , M, B, X, -, R, 0, 6)
  - idempotency: na: admin operations are direct repository mutations

---
Gate status: OK
